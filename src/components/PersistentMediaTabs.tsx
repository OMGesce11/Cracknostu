import { pageForUrl } from "../lib/internal";
import { MediaPlayerPage } from "./MediaPlayerPage";

type MediaTab = { id: string; url: string | null };

/** Each open media tab retains its player until that tab closes or navigates away. */
export function PersistentMediaTabs({ tabs, activeId, visible }: { tabs: MediaTab[]; activeId: string; visible: boolean }) {
  return <>{tabs.filter((tab) => tab.url && pageForUrl(tab.url)?.id === "media").map((tab) => (
    <div key={tab.id} data-persistent-media-tab={tab.id} className="absolute inset-0" style={{ display: visible && tab.id === activeId ? "block" : "none" }}>
      <MediaPlayerPage />
    </div>
  ))}</>;
}
