"use client";

/** Fills the screen with the Game Day Board, for a control room monitor (Jake, 2026-11-13). */
export function FullScreenButton() {
  return (
    <button
      type="button"
      className="btn-secondary"
      onClick={() => {
        const board = document.getElementById("game-day-board");
        if (document.fullscreenElement) void document.exitFullscreen();
        else void board?.requestFullscreen?.();
      }}
    >
      Full Screen
    </button>
  );
}
