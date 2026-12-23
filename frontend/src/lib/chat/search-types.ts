export type ChatSearchResults = {
  messages: Array<{
    id: string;
    conversationId: string;
    body: string;
    snippet: string;
    messageType: string;
    threadRootId: string | null;
    senderFullName: string;
    conversationName: string;
    createdAt: string;
  }>;
  media: Array<{
    attachmentId: string;
    messageId: string;
    conversationId: string;
    fileName: string;
    mimeType: string;
    storagePath: string;
    messageType: string;
    conversationName: string;
    createdAt: string;
  }>;
  people: Array<{
    id: string;
    fullName: string;
    email: string;
    online?: boolean;
  }>;
  channels: Array<{
    id: string;
    name: string;
    type: "CHANNEL" | "DM" | "INBOX";
    slug: string | null;
    iconUrl?: string | null;
    description?: string | null;
  }>;
};
