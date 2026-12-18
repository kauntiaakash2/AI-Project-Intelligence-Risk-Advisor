import { createRoot } from "react-dom/client";
import ProfileCard from "./ProfileCard";

createRoot(document.getElementById("developer-profile")).render(
  <ProfileCard
    name="Akash Agarwal"
    title="Creator & developer"
    avatarUrl="/assets/site/akash.jpg"
    profileUrl="https://kauntiaakash2.tech/"
  >
    I built Project Intelligence to help teams check what changed between the project plan and the latest
    update.
  </ProfileCard>,
);
