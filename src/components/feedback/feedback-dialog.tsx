"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { useDemo } from "@/components/providers/demo-provider";
import { useSendFeedback } from "@/hooks/use-send-feedback";
import { FEEDBACK_TYPES, MAX_DETAILS, MAX_TITLE, detectDevice, type FeedbackType } from "@/lib/feedback";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Textarea } from "@/components/ui/textarea";

// Slower than the default dialog so the motion is visible; closing is quicker.
// Skipped when the device asks for reduced motion.
const FADE =
  "ease-out data-open:duration-300 data-closed:duration-200 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none";
const SLIDE = "data-open:slide-in-from-bottom-8 data-closed:slide-out-to-bottom-8";

const TYPE_OPTIONS = FEEDBACK_TYPES.map(({ value, label }) => ({ value, label }));

interface FeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FeedbackDialog({ open, onOpenChange }: FeedbackDialogProps) {
  const pathname = usePathname();
  const { isDemoMode } = useDemo();
  const send = useSendFeedback();
  const [type, setType] = useState<FeedbackType>("bug");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");

  // Text is kept if the dialog is closed early or sending fails, and cleared
  // once an issue exists.
  // The result is cleared after the closing animation, so the form doesn't
  // flash back in while the window fades out.
  const handleOpenChangeComplete = (isOpen: boolean) => {
    if (!isOpen && !send.isPending) send.reset();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (send.isPending) return;
    send.mutate(
      {
        type,
        title,
        details,
        page: pathname,
        screen: `${window.innerWidth}x${window.innerHeight}`,
        device: detectDevice(
          window.matchMedia("(pointer: fine)").matches,
          window.screen.width,
          window.screen.height
        ),
      },
      {
        onSuccess: () => {
          setTitle("");
          setDetails("");
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} onOpenChangeComplete={handleOpenChangeComplete}>
      <DialogContent className={cn("sm:max-w-md", FADE, SLIDE)} overlayClassName={FADE}>
        <DialogHeader>
          <DialogTitle>{send.data ? "Feedback sent" : "Send feedback"}</DialogTitle>
          <DialogDescription>
            {isDemoMode
              ? "Sending feedback is not available in demo mode."
              : send.data
                ? `Created issue #${send.data.number} on GitHub.`
                : "This creates an issue in the app's private GitHub repository."}
          </DialogDescription>
        </DialogHeader>

        {send.data ? (
          <DialogFooter className="animate-in fade-in-0 duration-300 motion-reduce:animate-none">
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href={send.data.url} target="_blank" rel="noreferrer" />}
            >
              View issue
              <ExternalLink />
            </Button>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </DialogFooter>
        ) : (
          !isDemoMode && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <SegmentedToggle options={TYPE_OPTIONS} value={type} onChange={setType} />
              <div className="space-y-2">
                <Label htmlFor="feedbackTitle">Title</Label>
                <Input
                  id="feedbackTitle"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={MAX_TITLE}
                  placeholder="Short summary"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="feedbackDetails">Details</Label>
                <Textarea
                  id="feedbackDetails"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  maxLength={MAX_DETAILS}
                  placeholder="Optional. What happened, or what would you like?"
                  className="max-h-60"
                  rows={5}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                The page you&apos;re on, your device, the window size and the app version are added automatically.
              </p>
              {send.error && <p className="text-sm text-destructive">{send.error.message}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!title.trim() || send.isPending}>
                  {send.isPending ? "Sending..." : "Send"}
                </Button>
              </DialogFooter>
            </form>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
