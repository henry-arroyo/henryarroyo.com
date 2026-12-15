import { fill, h } from "./dom.ts";

const players = [...document.querySelectorAll<HTMLElement>("[data-player]")];

function close(player: HTMLElement) {
  const button = player.querySelector("[data-play]")!;
  const frame = player.querySelector<HTMLElement>("[data-embed]")!;
  fill(frame);
  frame.hidden = true;
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", `Play ${player.dataset.title}`);
}

function open(player: HTMLElement) {
  const { player: track, title } = player.dataset;
  const button = player.querySelector("[data-play]")!;
  const frame = player.querySelector<HTMLElement>("[data-embed]")!;
  const options = new URLSearchParams({
    url: track!, auto_play: "true", visual: "true", hide_related: "true", show_comments: "false", show_reposts: "false", show_teaser: "false",
  });
  fill(frame, h("iframe", { src: `https://w.soundcloud.com/player/?${options}`, title: `${title}, playing from SoundCloud`, allow: "autoplay", referrerpolicy: "strict-origin" }));
  frame.hidden = false;
  button.setAttribute("aria-expanded", "true");
  button.setAttribute("aria-label", `Stop ${title}`);
}

/** One at a time. The frame is SoundCloud's own player, so pausing and seeking work even where a browser refuses to start it for us. */
for (const player of players) {
  player.querySelector("[data-play]")!.addEventListener("click", () => {
    const playing = player.querySelector("iframe") !== null;
    players.forEach(close);
    if (!playing) open(player);
  });
}
document.addEventListener("lenschange", () => players.filter((p) => !p.closest("[data-reading]")).forEach(close));
