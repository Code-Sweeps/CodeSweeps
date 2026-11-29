import { useCallback, useEffect, useState } from "react";
import HomePage from "./HomePage";
import LandingPage, { Robot } from "./LandingPage";
import PlayPage from "./PlayPage";
import TeacherCorner from "../levels/TeacherCorner";
import SetupScreen from "../setup/SetupScreen";
import LevelMaker from "../levels/LevelMaker";
import { LEVELS } from "../levels/levels";
import { loadCustomLevels } from "../levels/customLevels";
import { loadProgress, type LevelProgress } from "../levels/progress";
import type { Level } from "../levels/types";
import { go, href, parseRoute, type Route } from "./routes";
import { getSession, startRobotLink } from "./robotSession";
import ConnectionPill from "../run/ConnectionPill";
import type { ConnectionStatus } from "../robot/esp32Robot";
import PageHelp from "./PageHelp";
import "@fontsource-variable/lexend"; // fonts are bundled so they work offline in class
import "@fontsource/lilita-one";
import "./App.css";

// The app shell: a slim top bar and one page at a time, picked from the URL hash.

export default function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const [customLevels, setCustomLevels] = useState<Level[]>(() => loadCustomLevels());
  const [progress, setProgress] = useState<LevelProgress>(() => loadProgress());
  // The real robot's connection, for the top bar.
  const { real } = getSession();
  const [link, setLink] = useState<ConnectionStatus>(() => real.getStatus());
  useEffect(() => real.onStatus(setLink), [real]);
  // Find the robot (roomba.local) as soon as the app opens.
  useEffect(() => startRobotLink(), []);

  useEffect(() => {
    const onHash = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const refreshCustom = useCallback(() => setCustomLevels(loadCustomLevels()), []);

  // The landing page has the whole screen to itself: no top bar.
  if (route.page === "landing") {
    return (
      <div className="app">
        <LandingPage onDone={() => go({ page: "home" })} />
      </div>
    );
  }
  const allLevels = [...LEVELS, ...customLevels];

  let page;
  if (route.page === "home") {
    page = <HomePage customLevels={customLevels} progress={progress} />;
  } else if (route.page === "play" || route.page === "free") {
    const level = route.page === "play" ? (allLevels.find((l) => l.id === route.levelId) ?? null) : null;
    if (route.page === "play" && !level) {
      page = <NotFound />;
    } else {
      // The next level in the same list (built-in or class levels).
      const list = level?.custom ? customLevels : LEVELS;
      const next = level ? (list[list.indexOf(level) + 1] ?? null) : null;
      page = (
        <PlayPage
          key={level ? level.id : "free"}
          level={level}
          nextLevel={next}
          onProgress={setProgress}
        />
      );
    }
  } else if (route.page === "teacher") {
    // Robot setup (only the teacher switches to the real robot), then class levels.
    page = (
      <>
        <SetupScreen />
        <TeacherCorner levels={customLevels} onChange={refreshCustom} />
      </>
    );
  } else {
    const editing = route.editId === null ? null : (customLevels.find((l) => l.id === route.editId) ?? null);
    page = (
      <LevelMaker
        key={route.editId ?? "new"}
        editing={editing}
        existing={customLevels}
        onSaved={(lvl) => {
          refreshCustom();
          go({ page: "play", levelId: lvl.id });
        }}
        onCancel={() => go({ page: "teacher" })}
      />
    );
  }

  const active = route.page === "maker" ? "teacher" : route.page;

  // The play page fits the screen; its panels scroll, not the page.
  const fit = route.page === "play" || route.page === "free";

  return (
    <div className={fit ? "app app-fit" : "app"}>
      <header className="sitebar">
        <a className="brand" href={href({ page: "home" })}>
          <span className="brand-mark" aria-hidden="true">
            <Robot />
          </span>
          CodeSweep
        </a>
        <ConnectionPill link={link} />
        <nav className="sitenav" aria-label="Main">
          <a
            className={active === "home" || active === "play" ? "active" : ""}
            href={href({ page: "home" })}
            data-help="nav-levels"
          >
            Levels
          </a>
          <a className={active === "free" ? "active" : ""} href={href({ page: "free" })} data-help="nav-free">
            Free play
          </a>
          <a
            className={active === "teacher" ? "active" : ""}
            href={href({ page: "teacher" })}
            data-help="nav-teacher"
          >
            Teacher corner
          </a>
        </nav>
      </header>
      {page}
      <PageHelp />
    </div>
  );
}

function NotFound() {
  return (
    <main className="page narrow">
      <h1>We can't find that level</h1>
      <p>It may have been deleted, or it was made on another computer.</p>
      <a className="btn btn-primary" href={href({ page: "home" })}>
        Back to all levels
      </a>
    </main>
  );
}
