import {
  DefaultSidebar,
  Sidebar,
  THEME,
  useExcalidrawAPI,
} from "@excalidraw/excalidraw";
import { useEffect } from "react";
import {
  messageCircleIcon,
  presentationIcon,
} from "@excalidraw/excalidraw/components/icons";
import { LinkButton } from "@excalidraw/excalidraw/components/LinkButton";
import { useUIAppState } from "@excalidraw/excalidraw/context/ui-appState";

import { goToBookmark, readBookmarks } from "../data/bookmarks";

import { BookmarksPanel } from "./BookmarksPanel";
import { isTablet } from "../data/sync/tablet";

import { ProjectsPanel } from "./ProjectsPanel";
import { TabletProjects } from "./TabletProjects";

import "./AppSidebar.scss";

type SidebarPromoCopyProps = {
  text: string;
};

const SidebarPromoCopy = (props: SidebarPromoCopyProps) => {
  return (
    <div className="app-sidebar-promo-copy">
      <div className="app-sidebar-promo-illustration" aria-hidden="true">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 300 250"
          className="app-sidebar-promo-heart"
        >
          <path
            d="M 145 75
           C 110 35, 60 55, 65 120
           C 70 180, 140 190, 215 200
           C 225 180, 260 110, 235 55
           C 210 -5, 140 20, 160 105"
            fill="none"
            stroke="#D06B64"
            strokeWidth="16"
            strokeLinecap="round"
          />
        </svg>

        <div className="app-sidebar-promo-trial-note excalifont">
          14 days of
          <br />
          free trial
        </div>
        <svg
          className="app-sidebar-promo-trial-arrow"
          viewBox="0 0 72 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M5 6C23 1 50 8 48 32"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M42 26L48 32L54 26"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="app-sidebar-promo-text">{props.text}</div>
    </div>
  );
};

const folderIcon = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
  </svg>
);

const bookmarkIcon = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z" />
  </svg>
);

export const AppSidebar = () => {
  const { theme, openSidebar } = useUIAppState();
  const excalidrawAPI = useExcalidrawAPI();

  // The sidebar never opens by itself. Only its "docked" preference is set once, after the
  // initial scene finished loading (which would otherwise reset it).
  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }
    const id = window.setInterval(() => {
      if (!excalidrawAPI.getAppState().isLoading) {
        window.clearInterval(id);
        excalidrawAPI.updateScene({
          appState: { defaultSidebarDockedPreference: true },
        });
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [excalidrawAPI]);

  // Alt+1 … Alt+9: jump to a bookmark of the open canvas
  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      const m = /^Digit([1-9])$/.exec(e.code);
      if (!m || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
        return;
      }
      const b = readBookmarks(excalidrawAPI)[Number(m[1]) - 1];
      if (b) {
        e.preventDefault();
        goToBookmark(excalidrawAPI, b);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [excalidrawAPI]);

  return (
    <DefaultSidebar>
      <DefaultSidebar.TabTriggers>
        <Sidebar.TabTrigger tab="projects">{folderIcon}</Sidebar.TabTrigger>
        <Sidebar.TabTrigger tab="bookmarks">{bookmarkIcon}</Sidebar.TabTrigger>
      </DefaultSidebar.TabTriggers>
      <Sidebar.Tab tab="bookmarks" className="px-0">
        <BookmarksPanel />
      </Sidebar.Tab>
      <Sidebar.Tab tab="projects" className="px-0">
        {excalidrawAPI &&
          (isTablet() ? <TabletProjects /> : <ProjectsPanel excalidrawAPI={excalidrawAPI} />)}
      </Sidebar.Tab>
    </DefaultSidebar>
  );
};
