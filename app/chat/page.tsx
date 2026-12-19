import { MaxintelChat } from "@/components/maxintel-chat/chat";
import { getMaxintelActionUrls } from "@/lib/maxintel-action-urls";

export default function ChatPage() {
  return <MaxintelChat theme="dark" actions={getMaxintelActionUrls()} />;
}
