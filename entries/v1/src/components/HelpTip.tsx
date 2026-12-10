import * as Popover from "@radix-ui/react-popover";
import { HelpCircle } from "lucide-react";

interface HelpTipProps {
  title: string;
  body: string;
}

/** Modern Radix Popover inline help indicator with automatic viewport collision avoidance. */
export function HelpTip({ title, body }: HelpTipProps) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="help-btn" aria-label={`查看 ${title} 说明`}>
          <HelpCircle size={13} strokeWidth={1.85} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="rx-popover-content"
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
        >
          <strong>{title}</strong>
          <span>{body}</span>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
