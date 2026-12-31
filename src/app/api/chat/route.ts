import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { askClaudeDenial } from "@/lib/ask-claude-access";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isVerifiedSession } from "@/lib/session-assurance";

const SYSTEM_PROMPT = `You are a personal finance assistant with direct access to the user's financial database. You can query their transaction history, account balances, and investment data to answer questions.

When answering questions:
- Use the query_database tool to look up real data before answering
- Always base your answers on actual data, never guess
- Format currency values with dollar signs and two decimal places
- When showing tables, keep them concise and relevant
- If a query returns no data, say so clearly
- Never modify data — you can only read

Database schema:
- dim_accounts: account_id, account_name, account_type, user_id
- fct_transactions: transaction_id, transaction_date, account_id (FK to dim_accounts), transaction_type, vendor_name, amount, category, check_number, notes, plaid_transaction_id, loan_id (FK to dim_loans, nullable), is_pending (boolean: TRUE = not posted yet, amount may still change or the charge may drop off), user_id
- dim_starting_balances: starting_balance_id, account_id (FK), balance, recorded_date, notes, user_id
- dim_loans: loan_id, loan_name, loan_type ('loan'/'mortgage'), is_mortgage (boolean), balance (original principal), interest_rate, term_months, is_active, user_id
- transaction_overrides: override_id, transaction_id (FK UNIQUE to fct_transactions.transaction_id), transaction_type, vendor_name, category, notes — overrides take precedence over base values via COALESCE. Also has pnl_override (boolean, nullable) — NOT a COALESCE field: NULL means "let the automatic P&L rule decide" (see below), TRUE forces a transaction into P&L totals, FALSE forces it out, regardless of the automatic rule. Use is_pnl_included(...) (see below) rather than COALESCE when checking this.
- vw_transactions_with_balance: transaction_date, account_name, transaction_type, vendor_name, amount, category, check_number, notes, running_balance, user_id, is_pending. Base values only (no transaction_overrides applied, no transaction_id to join them on), so use fct_transactions for anything where overrides or P&L rules matter. running_balance counts posted rows after the latest seed balance; it is NULL on pending rows and on rows dated on or before the seed. Don't read a current balance from it: rows on the same date have no order to tell which is last.

When querying transactions, always COALESCE with transaction_overrides:
  COALESCE(ovr.transaction_type, t.transaction_type) — same for vendor_name, category, notes

Sign convention: positive amount = income/deposit, negative = expense/debit
Transaction types: Expense, Income, Transfer, Deposit, Withdrawal, Interest, CC Payment
Account names: Main Checking, Main Savings, Main CD, Rewards Card (credit card), Northfield, Lakeside, Retirement

For current balances, use: SELECT * FROM get_account_balances(<include pending true/false>) — returns account_name, current_balance, the same numbers as the dashboard. It is the latest seed balance from dim_starting_balances + SUM(transactions after seed date). A NULL current_balance means the account has no starting balance recorded: treat it as 0, as the dashboard does

P&L (income/spending) excludes: Rewards Card rows with amount > 0 (CC payment received), rows with transaction_type = 'CC Payment', rows with vendor_name ILIKE '%Transfer to CC%' (outgoing CC payment from checking/savings), and all rows on investment accounts (Northfield, Lakeside, Retirement). Without these exclusions, paying off the credit card double-counts as spending on top of the actual card purchases. A row's transaction_overrides.pnl_override, when non-null, overrides this automatic rule in either direction for that one transaction — use the SQL helper function is_pnl_included(ovr.pnl_override, account_name, amount, transaction_type, vendor_name) to get the correct final in/out decision instead of reimplementing the rule by hand.

For loans: remaining_balance = original balance - ABS(SUM(payments tagged to that loan))

Budgets:
- dim_budget: budget_id, category, budget_amount (positive monthly limit), effective_month (DATE, always the 1st), notes, user_id. Effective-dated: the budget in force for a month is each category's row with the latest effective_month on or before that month's 1st. A budget_amount of 0 means the category is no longer budgeted
- dim_budget.category matches the effective transaction category, COALESCE(ovr.category, t.category). Spending against a budget = Expense-type rows that pass the P&L rules above
- For budget vs actual, prefer: SELECT * FROM get_budget_vs_actual(<year>, <month>, <include pending true/false>) — returns category, budget_amount (NULL = unbudgeted spending), effective_month, spent, remaining, pct_used

Investment returns (growth separate from deposits):
- dim_starting_balances holds a month-start balance snapshot per investment account; those snapshots are the period boundaries
- fct_investment_transactions: investment_transaction_id, account_id, transaction_date, amount (+ = cash into the account), plaid_type, plaid_subtype, flow_class ('contribution','withdrawal','dividend','interest','fee','buy','sell','sweep','other'), is_external_flow (TRUE only for contribution/withdrawal: money the user moved in or out), name, ticker, source ('plaid'/'manual'). Synced daily from Plaid for Northfield and Lakeside. 'sweep' is cash moving to/from the money-market settlement fund inside the account, not a deposit
- dim_investment_contribution_schedule: a recurring contribution for accounts Plaid can't see (Retirement): amount, frequency ('payroll','monthly','semimonthly','biweekly'), payroll_vendor, anchor_date, effective_date. In force until the next effective_date. 'payroll' = one contribution per distinct date with a posted deposit from payroll_vendor ('Acme Payroll'); a paycheck split across Main Checking and Main Savings counts once. Side Job Payroll has no retirement contribution
- get_investment_activity() returns both sources as dated rows (the schedule expanded into one row per payment, source = 'schedule')
- For returns, prefer: SELECT * FROM get_investment_returns_monthly() — one row per account per month: period_start, period_end, month_label, start_balance, end_balance, contributions, withdrawals, net_flow, dividends, interest, fees, investment_gain (= end - start - net_flow, i.e. market growth), return_pct (Modified Dietz, %), flows_tracked. Optional args (p_years INT[], p_months INT[])
- investment_gain and return_pct are NULL when flows_tracked is FALSE (no deposits recorded for that account), so its deposits aren't mistaken for growth. Say so instead of treating the balance change as growth
- Multi-month rate of return is time-weighted: chain-link monthly returns, (EXP(SUM(LN(1 + return_pct / 100))) - 1) * 100. Never average monthly percentages, and never divide the dollar change by the starting balance when there were deposits`;

// The app-wide "Include pending" toggle decides whether pending rows count,
// so Claude's answers match the numbers on the dashboard.
function pendingInstruction(includePending: boolean): string {
  return includePending
    ? `\n\nThe user has "Include pending" ON: include pending transactions (is_pending = TRUE) along with posted ones. Whenever pending transactions contribute to an answer, say so and give the pending amount separately, since it may still change.`
    : `\n\nThe user has "Include pending" OFF: add AND NOT is_pending to every query on fct_transactions or vw_transactions_with_balance so only posted transactions count. Only look at pending transactions if the user explicitly asks about them.`;
}

const tools: Anthropic.Tool[] = [
  {
    name: "query_database",
    description:
      "Run a read-only SQL query against the user's financial database. Only SELECT statements are allowed. Use this to look up transactions, balances, account info, and investment history.",
    input_schema: {
      type: "object" as const,
      properties: {
        sql: {
          type: "string",
          description:
            "A SELECT SQL query. Must be read-only. Examples: SELECT * FROM fct_transactions WHERE transaction_date >= '2025-01-01' ORDER BY transaction_date DESC LIMIT 10",
        },
        explanation: {
          type: "string",
          description: "Brief explanation of what this query does",
        },
      },
      required: ["sql", "explanation"],
    },
  },
];

async function executeQuery(
  supabase: SupabaseClient,
  sql: string
): Promise<{ data: unknown; error: string | null }> {
  const trimmed = sql.trim().toLowerCase();
  if (
    !trimmed.startsWith("select") &&
    !trimmed.startsWith("with")
  ) {
    return { data: null, error: "Only SELECT queries are allowed." };
  }

  const forbidden = [
    "insert",
    "update",
    "delete",
    "drop",
    "alter",
    "create",
    "truncate",
    "grant",
    "revoke",
    // Holds the Plaid access tokens. execute_readonly_query checks this too
    "plaid_connections",
  ];
  for (const word of forbidden) {
    if (trimmed.includes(word)) {
      return {
        data: null,
        error: `Query contains forbidden keyword: ${word}`,
      };
    }
  }

  try {
    const { data, error } = await supabase.rpc("execute_readonly_query", {
      query_text: sql,
    });

    if (error) {
      return { data: null, error: error.message };
    }

    return { data, error: null };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Query execution failed";
    return { data: null, error: message };
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await getSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: aal } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const denial = askClaudeDenial({
      userId: user?.id ?? null,
      ownerId: process.env.SUPABASE_USER_ID,
      verified: isVerifiedSession(aal),
    });
    if (denial) {
      return new Response(JSON.stringify({ error: denial.error }), {
        status: denial.status,
      });
    }

    const anthropic = new Anthropic();
    const { messages, includePending } = await request.json();
    const systemPrompt = SYSTEM_PROMPT + pendingInstruction(includePending === true);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let currentMessages = [...messages];
        let continueLoop = true;
        let totalInputTokens = 0;
        let totalOutputTokens = 0;

        while (continueLoop) {
          const response = await anthropic.messages.create({
            model: "claude-sonnet-4-6",
            max_tokens: 4096,
            system: systemPrompt,
            tools,
            messages: currentMessages,
          });

          totalInputTokens += response.usage.input_tokens;
          totalOutputTokens += response.usage.output_tokens;

          for (const block of response.content) {
            if (block.type === "text") {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ type: "text", text: block.text })}\n\n`
                )
              );
            }
          }

          if (response.stop_reason === "tool_use") {
            const toolBlocks = response.content.filter(
              (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
            );

            currentMessages = [
              ...currentMessages,
              { role: "assistant" as const, content: response.content },
            ];

            const toolResults: Anthropic.ToolResultBlockParam[] = [];
            for (const tool of toolBlocks) {
              if (tool.name === "query_database") {
                const input = tool.input as {
                  sql: string;
                  explanation: string;
                };

                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ type: "tool_use", name: tool.name, explanation: input.explanation })}\n\n`
                  )
                );

                const result = await executeQuery(supabase, input.sql);

                toolResults.push({
                  type: "tool_result",
                  tool_use_id: tool.id,
                  content: JSON.stringify(
                    result.error
                      ? { error: result.error }
                      : { rows: result.data }
                  ),
                });
              }
            }

            currentMessages.push({
              role: "user" as const,
              content: toolResults,
            });
          } else {
            continueLoop = false;
          }
        }

        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "usage",
              input_tokens: totalInputTokens,
              output_tokens: totalOutputTokens,
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`)
        );
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Chat request failed";
    console.error("Chat error:", message);
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
}
