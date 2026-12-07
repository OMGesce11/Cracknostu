import { Sidebar } from "./components/Sidebar";
import { TabBar } from "./components/TabBar";
import { AddressBar } from "./components/AddressBar";
import { BrowserView } from "./components/BrowserView";
import { TabsProvider } from "./store/tabs";

function Shell() {
  return (
    <div className="h-screen w-screen flex bg-crack-bg text-crack-text overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top chrome */}
        <div className="flex flex-col shrink-0">
          <TabBar />
          <AddressBar />
        </div>

        {/* Content */}
        <div className="flex-1 flex flex-col min-h-0 bg-crack-bg">
          <BrowserView />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <TabsProvider>
      <Shell />
    </TabsProvider>
  );
}
