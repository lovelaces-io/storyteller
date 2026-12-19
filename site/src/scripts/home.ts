// The home page's motion: the closing card, the headline's last word, the folding demo and the console wall.
// Everything still makes sense without it: the markup holds the text, and reduced motion gets the end state.

const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Run an action once the element is on screen, and tell it when it leaves */
function whileOnScreen(element: Element, onChange: (isOnScreen: boolean) => void): void {
  new IntersectionObserver(([entry]) => onChange(entry?.isIntersecting ?? false)).observe(element);
}

// The closing card lists this page's sections, as the page's own story
const sections = [...document.querySelectorAll<HTMLElement>(".sec")];
const endCard = document.querySelector(".end-card");
if (endCard) {
  const rows = sections.map((section, index) => {
    const time = `14:${String(30 + index).padStart(2, "0")}:00`;
    return `<li><span class="t">${time}</span>  <a href="#${section.id}">${section.querySelector("h2")?.textContent ?? ""}</a></li>`;
  });
  endCard.innerHTML = `<div class="card"><div class="h"><span class="lv-info">ok</span><b>storyteller.lovelaces.io</b><span class="m">you · ${sections.length} moments</span></div><ol>${rows.join("")}</ol></div>`;
}

// The headline's last word changes every few seconds: the old word lifts out, the new one rises in.
// Words listed in data-failed-words show in red, the way a failed story does.
for (const element of document.querySelectorAll<HTMLElement>(".typed")) {
  const words = (element.dataset.words ?? "").split("|");
  const failedWords = new Set((element.dataset.failedWords ?? "").split("|").filter(Boolean));
  element.innerHTML = `<span class="w"></span>`;
  const slot = element.querySelector<HTMLElement>(".w")!;
  const showWord = (word: string) => {
    slot.textContent = word;
    element.classList.toggle("is-failed", failedWords.has(word));
  };
  showWord(words[0] ?? "");
  if (isStill) continue;
  let wordIndex = 0;
  setInterval(() => {
    slot.classList.add("out");
    setTimeout(() => {
      wordIndex = (wordIndex + 1) % words.length;
      showWord(words[wordIndex] ?? "");
      slot.classList.replace("out", "enter");
      requestAnimationFrame(() => requestAnimationFrame(() => slot.classList.remove("enter")));
    }, 300);
  }, 3200);
}

// The demo: lines from three checkouts arrive, a41's are found, then they become one story card
for (const demo of document.querySelectorAll<HTMLElement>(".demo")) {
  const terminal = demo.querySelector<HTMLElement>(".term")!;
  const state = demo.querySelector<HTMLElement>(".state")!;
  const lines = [...terminal.querySelectorAll<HTMLElement>(".ln")];
  const storyLines = lines.filter((line) => line.classList.contains("a41"));
  const card = terminal.querySelector<HTMLElement>(".card")!;
  // Each card row comes from one a41 line: started is the header, then cart, charging, the error, charged
  const cardRows = [card.querySelector<HTMLElement>(".h")!, ...card.querySelectorAll<HTMLElement>("li")];
  const sources = [0, 1, 2, 3, 5];
  const isWide = () => matchMedia("(min-width: 821px)").matches;
  if (isStill) {
    for (const line of lines) line.classList.add("in");
    terminal.className = "term focus fold told";
    state.textContent = "a41, as one story";
    continue;
  }
  let timers: ReturnType<typeof setTimeout>[] = [];
  let isOnScreen = false;
  let isPlaying = false;
  const later = (milliseconds: number, action: () => void) => timers.push(setTimeout(action, milliseconds));
  const stop = () => { timers.forEach(clearTimeout); timers = []; isPlaying = false; };
  // Measure where the story's lines sit, show the card, then start each card row from its line and let it slide home
  const becomeTheStory = () => {
    const from = storyLines.map((line) => line.getBoundingClientRect());
    terminal.classList.add("told");
    cardRows.forEach((row, index) => {
      const source = from[sources[index] ?? 0] ?? from.at(-1);
      if (!source) return;
      const target = row.getBoundingClientRect();
      row.animate(
        [{ transform: `translate(${source.left - target.left}px, ${source.top - target.top}px)`, opacity: 0.3 }, { transform: "none", opacity: 1 }],
        { duration: 820, delay: index * 70, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" },
      );
    });
  };
  const play = () => {
    stop();
    isPlaying = true;
    terminal.className = "term";
    for (const line of lines) line.classList.remove("in", "hit");
    state.textContent = "3 checkouts at once";
    lines.forEach((line, index) => later(300 + index * 160, () => line.classList.add("in")));
    let at = 300 + lines.length * 160 + 900;
    later(at, () => {
      terminal.classList.add("focus");
      state.textContent = "find a41";
      storyLines.forEach((line, index) => later(index * 110, () => line.classList.add("hit")));
    });
    at += 1700;
    if (!isWide()) {
      later(at, () => { terminal.classList.add("fold"); state.textContent = "fold the rest"; });
      at += 1100;
    }
    later(at, () => { becomeTheStory(); state.textContent = "a41, as one story"; });
    at += 5200;
    later(at, () => terminal.classList.add("out"));
    at += 600;
    later(at, () => (isOnScreen ? play() : stop()));
  };
  whileOnScreen(demo, (visible) => {
    isOnScreen = visible;
    if (isOnScreen && !isPlaying) play();
  });
}

// The wall of console output behind the hero and the closing section: interleaved lines from many requests,
// jobs and agent runs, the way a busy app's log really reads. Two copies of each column scroll as one seamless loop.
document.querySelectorAll<HTMLElement>(".wall").forEach((wall, wallIndex) => {
  const screen = wall.querySelector<HTMLElement>(".screen")!;
  let seed = 41 + wallIndex * 977;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const below = (limit: number) => Math.floor(random() * limit);
  const id = () => below(4096).toString(16).padStart(3, "0");
  const shapes: (() => string | [string, string])[] = [
    () => `[${id()}] checkout started`, () => `[${id()}] cart valid, ${1 + below(5)} items`, () => `[${id()}] charging card`,
    () => `[${id()}] charged`, () => `GET /health 200 2ms`, () => `GET /api/cart 200 ${8 + below(40)}ms`,
    () => `POST /api/checkout 201 ${200 + below(300)}ms`, () => `[worker-${1 + below(4)}] resize-image done`,
    () => `sync: fetched ${20 + below(60)} invoices`, () => `cache miss: price-list`, () => `queue depth ${below(30)}`,
    () => `[agent] tool call: search_docs`, () => `[agent] step ${1 + below(9)} done`,
    () => ["w", `WARN retrying stripe (attempt ${2 + below(2)})`], () => ["e", `[${id()}] ERROR gateway timeout`],
    () => ["g", `snag  Checkout {order=${id()}}  4.0s · 5 moments`], () => ["g", `ok  Nightly sync  12.6s · 7 moments`],
  ];
  const column = (lineCount: number) => {
    let seconds = 52200 + below(600);
    const rows = Array.from({ length: lineCount }, () => {
      seconds += random() < 0.6 ? 0 : 1;
      const made = shapes[below(shapes.length)]!();
      const [tone, text] = Array.isArray(made) ? made : ["", made];
      const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
      return `<div${tone ? ` class="${tone}"` : ""}>${time}  ${text}</div>`;
    }).join("");
    return rows + rows;
  };
  screen.innerHTML = [64, 78, 58, 70].map((speed) => `<div class="stream"><div class="run" style="--speed:${speed}s">${column(44)}</div></div>`).join("");
  // Scroll only while it can be seen: on screen, and in a tab that's showing
  let isOnScreen = false;
  const update = () => wall.classList.toggle("paused", !isOnScreen || document.hidden);
  whileOnScreen(wall, (visible) => { isOnScreen = visible; update(); });
  document.addEventListener("visibilitychange", update);
});
