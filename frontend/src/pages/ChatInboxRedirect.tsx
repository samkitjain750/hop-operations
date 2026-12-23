import { Navigate } from "react-router-dom";

/** Old /notifications and /activity links land on the Inbox page. */
export default function ChatInboxRedirect() {
  return <Navigate to="/inbox" replace />;
}
