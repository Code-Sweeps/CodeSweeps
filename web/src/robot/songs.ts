// Ids 4+ play here. The same id is sent in {"cmd":"sound","id":N}.
// shortcut: the Roomba only stores songs 0-3, so these mp3s play on the smartboard. Move them onto the robot if it can play files.

const SONG_FILES: Record<number, string> = {
  4: "/sounds/baby-shark.mp3",
  5: "/sounds/clown-horn.mp3",
  6: "/sounds/barbie.mp3",
  7: "/sounds/celebrate.mp3",
};

let current: HTMLAudioElement | null = null;

/** Call from the Run click so a song later in the program is allowed to play. */
export function unlockSongs(): void {
  if (typeof Audio === "undefined") return;
  try {
    const warm = new Audio();
    warm.muted = true;
    void warm.play()?.catch(() => {});
  } catch {
    // No audio device.
  }
}

export function playBrowserSong(id: number): void {
  const file = SONG_FILES[id];
  if (!file || typeof Audio === "undefined") return;
  stopBrowserSong();
  try {
    const audio = new Audio(file);
    current = audio;
    void audio.play()?.catch(() => {});
  } catch {
    current = null;
  }
}

export function stopBrowserSong(): void {
  current?.pause();
  current = null;
}
