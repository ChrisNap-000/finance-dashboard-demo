"use client";

import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import { FeedbackDialog } from "@/components/feedback/feedback-dialog";
import { Button } from "@/components/ui/button";
import { useIsLaptop } from "@/hooks/use-is-laptop";

/**
 * Floating feedback button for laptops, at the bottom right. It is a round icon
 * that grows to the left to show its label on hover or keyboard focus. Phones
 * and tablets get Send Feedback in the Settings menu instead, where it takes no
 * room from the page. See-through until hovered, so rows behind it stay visible.
 */
export function FeedbackButton() {
  const isLaptop = useIsLaptop();
  const [open, setOpen] = useState(false);

  if (!isLaptop) return null;

  return (
    <>
      <Button
        className="group fixed right-6 bottom-5 z-30 h-10 gap-0 rounded-full px-[9px] bg-primary/20 text-primary shadow-sm backdrop-blur-[2px] hover:bg-primary/90 hover:text-primary-foreground focus-visible:bg-primary/90 focus-visible:text-primary-foreground"
        onClick={() => setOpen(true)}
      >
        <MessageSquarePlus className="size-5" />
        <span className="max-w-0 overflow-hidden opacity-0 transition-all duration-300 ease-out group-hover:max-w-32 group-hover:opacity-100 group-focus-visible:max-w-32 group-focus-visible:opacity-100 motion-reduce:transition-none">
          <span className="pr-1.5 pl-2">Send Feedback</span>
        </span>
      </Button>
      <FeedbackDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
