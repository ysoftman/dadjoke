import { type Joke, jokes } from "./jokes";

interface IndexedJoke extends Joke {
	originalIndex: number;
}

const allJokes: IndexedJoke[] = jokes.map((j, i) => ({
	...j,
	originalIndex: i,
}));

const BATCH_SIZE = 20;
let displayJokes: IndexedJoke[] = [...allJokes];
let currentIndex = 0;
let observer: IntersectionObserver | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;
let alwaysReveal = false;

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function createCardHtml(joke: IndexedJoke, batchPos: number): string {
	const number = joke.originalIndex + 1;
	return `
    <div class="card" style="--i:${batchPos}">
      <span class="card-number">${number}</span>
      <div>
        <div class="question">${escapeHtml(joke.question)}</div>
        <div class="answer-wrap"><div class="answer" id="answer-${number}">${escapeHtml(joke.answer)}</div></div>
      </div>
      <svg class="ico card-toggle" aria-hidden="true"><use href="#i-plus" /></svg>
    </div>`;
}

// The question is the control that opens its answer. With always-reveal on
// there is nothing to open, so it goes back to plain text.
function syncQuestionControl(question: Element) {
	if (alwaysReveal) {
		for (const attr of ["role", "tabindex", "aria-expanded", "aria-controls"]) {
			question.removeAttribute(attr);
		}
		return;
	}
	const card = question.closest(".card");
	const answerId = card?.querySelector(".answer")?.id;
	question.setAttribute("role", "button");
	question.setAttribute("tabindex", "0");
	question.setAttribute(
		"aria-expanded",
		String(card?.classList.contains("revealed") ?? false),
	);
	if (answerId) question.setAttribute("aria-controls", answerId);
}

function renderBatch(container: HTMLElement) {
	const end = Math.min(currentIndex + BATCH_SIZE, displayJokes.length);
	if (currentIndex >= displayJokes.length) return;

	const fragment = document.createDocumentFragment();
	const temp = document.createElement("div");

	for (let i = currentIndex; i < end; i++) {
		const joke = displayJokes[i];
		if (!joke) continue;
		temp.innerHTML = createCardHtml(joke, i - currentIndex);
		const card = temp.firstElementChild as HTMLElement;
		const question = card.querySelector<HTMLElement>(".question");
		if (question) {
			syncQuestionControl(question);
			const toggle = () => {
				if (alwaysReveal) return;
				const revealed = card.classList.toggle("revealed");
				question.setAttribute("aria-expanded", String(revealed));
			};
			// The whole row is the pointer target; the question is the keyboard one
			card.addEventListener("click", () => {
				// Dragging to select joke text ends in a click: leave the card as it is
				if (window.getSelection()?.toString()) return;
				toggle();
			});
			question.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					toggle();
				}
			});
		}
		fragment.appendChild(card);
	}

	const sentinel = container.querySelector(".scroll-sentinel");
	if (sentinel) {
		container.insertBefore(fragment, sentinel);
	} else {
		container.appendChild(fragment);
	}

	currentIndex = end;
}

function setupInfiniteScroll(container: HTMLElement) {
	if (observer) observer.disconnect();

	let sentinel = container.querySelector(".scroll-sentinel");
	if (!sentinel) {
		sentinel = document.createElement("div");
		sentinel.className = "scroll-sentinel";
		container.appendChild(sentinel);
	}

	observer = new IntersectionObserver(
		(entries, obs) => {
			for (const entry of entries) {
				if (entry.isIntersecting && currentIndex < displayJokes.length) {
					renderBatch(container);
					// Re-observe: a sentinel that stays in view fires no new callback
					obs.unobserve(entry.target);
					obs.observe(entry.target);
				}
			}
		},
		{ rootMargin: "200px" },
	);

	observer.observe(sentinel);
}

function shuffleArray<T>(arr: T[]): T[] {
	const shuffled = [...arr];
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[shuffled[i]!, shuffled[j]!] = [shuffled[j]!, shuffled[i]!];
	}
	return shuffled;
}

// Also cancels a pending debounced search so it can't overwrite the new list
function clearSearchInput() {
	clearTimeout(debounceTimer);
	const input = document.getElementById("search") as HTMLInputElement | null;
	if (input) input.value = "";
	const clearBtn = document.getElementById("search-clear");
	if (clearBtn) clearBtn.hidden = true;
}

function shuffle() {
	clearSearchInput();
	const countEl = document.getElementById("search-count");
	if (countEl) countEl.textContent = `${allJokes.length}개`;

	resetCards(shuffleArray(allJokes));
	window.scrollTo({ top: 0 });
}

// --- Search ---
function resetCards(filtered: IndexedJoke[], query = "") {
	const container = document.getElementById("cards");
	if (!container) return;

	const sentinel = container.querySelector(".scroll-sentinel");
	container.innerHTML = "";
	if (sentinel) container.appendChild(sentinel);

	displayJokes = filtered;
	currentIndex = 0;

	if (filtered.length === 0) {
		const msg = document.createElement("p");
		msg.className = "no-results";
		msg.innerHTML =
			'<svg class="ico" aria-hidden="true"><use href="#i-magnifying-glass" /></svg>';
		const term = document.createElement("strong");
		term.textContent = query;
		const text = document.createElement("span");
		text.append("‘", term, "’에 맞는 개그가 없어요. 다른 말로 검색해 보세요.");
		msg.append(text);
		container.insertBefore(msg, sentinel);
		return;
	}

	renderBatch(container);
	setupInfiniteScroll(container);
}

function search(query: string) {
	const q = query.trim().toLowerCase();
	const countEl = document.getElementById("search-count");

	const filtered = q
		? allJokes.filter(
				(j) =>
					j.question.toLowerCase().includes(q) ||
					j.answer.toLowerCase().includes(q),
			)
		: [...allJokes];

	if (countEl) countEl.textContent = `${filtered.length}개`;
	resetCards(filtered, query.trim());
	// Results start at the first match, wherever the old list was scrolled to
	window.scrollTo({ top: 0 });
}

// --- Random ---
// fromInline: the press came from the "다음 랜덤" button under the joke
function showRandom(fromInline = false) {
	const idx = Math.floor(Math.random() * allJokes.length);
	const joke = allJokes[idx];
	if (!joke) return;

	clearSearchInput();
	const countEl = document.getElementById("search-count");
	if (countEl) countEl.textContent = "1개";

	resetCards([joke]);

	const container = document.getElementById("cards");
	if (container) {
		const actions = document.createElement("div");
		actions.className = "random-actions";
		actions.innerHTML =
			'<button type="button" class="inline-random-btn"><svg class="ico" aria-hidden="true"><use href="#i-dice-five" /></svg>다음 랜덤</button>' +
			'<button type="button" class="inline-back-btn">전체 보기</button>';
		const nextBtn =
			actions.querySelector<HTMLButtonElement>(".inline-random-btn");
		nextBtn?.addEventListener("click", () => showRandom(true));
		actions.querySelector(".inline-back-btn")?.addEventListener("click", () => {
			search("");
			// This button goes away with the random view: hand focus back to
			// the button that opened it
			document.getElementById("random-btn")?.focus({ preventScroll: true });
		});
		container.insertBefore(
			actions,
			container.querySelector(".scroll-sentinel"),
		);
		// Re-rendering removed the button that was pressed; focus its replacement
		if (fromInline) nextBtn?.focus({ preventScroll: true });
	}

	window.scrollTo({ top: 0 });
}

// --- Dark mode ---
const DARK_KEY = "dadjoke-dark";
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function applyDarkMode(dark: boolean) {
	if (dark) {
		document.documentElement.setAttribute("data-theme", "dark");
	} else {
		document.documentElement.removeAttribute("data-theme");
	}
}

// Only the toggle saves a choice. Until then the system setting decides.
function setDarkMode(dark: boolean) {
	applyDarkMode(dark);

	try {
		localStorage.setItem(DARK_KEY, dark ? "1" : "0");
	} catch {
		/* noop */
	}
}

function savedDarkMode(): boolean | null {
	try {
		const saved = localStorage.getItem(DARK_KEY);
		if (saved !== null) return saved === "1";
	} catch {
		/* noop */
	}
	return null;
}

function isDarkMode(): boolean {
	return savedDarkMode() ?? darkQuery.matches;
}

// --- Always-reveal ---
const introEl = document.getElementById("intro");
const introDefault = introEl?.textContent?.trim() ?? "";

function setAlwaysReveal(on: boolean) {
	alwaysReveal = on;

	const container = document.getElementById("cards");
	if (container) {
		container.classList.toggle("always-reveal", on);
		// When turning off always-reveal, remove revealed class from all cards
		if (!on) {
			for (const card of container.querySelectorAll(".card.revealed")) {
				card.classList.remove("revealed");
			}
		}
		for (const question of container.querySelectorAll(".question")) {
			syncQuestionControl(question);
		}
	}

	// The line under the top bar says how answers open, so it follows the mode
	if (introEl) {
		introEl.textContent = on
			? (introEl.dataset.alwaysReveal ?? introDefault)
			: introDefault;
	}

	const btn = document.getElementById("reveal-toggle");
	if (btn) btn.setAttribute("aria-pressed", String(on));

	try {
		localStorage.setItem("dadjoke-always-reveal", on ? "1" : "0");
	} catch {
		/* noop */
	}
}

function isAlwaysReveal(): boolean {
	try {
		return localStorage.getItem("dadjoke-always-reveal") === "1";
	} catch {
		return false;
	}
}

// --- Init ---
const cardsEl = document.getElementById("cards");
if (cardsEl) {
	renderBatch(cardsEl);
	setupInfiniteScroll(cardsEl);
}

// Search count (initial)
const searchCountEl = document.getElementById("search-count");
if (searchCountEl) searchCountEl.textContent = `${allJokes.length}개`;

// Version
const versionEl = document.getElementById("version");
if (versionEl) {
	const version = process.env.PUBLIC_APP_VERSION ?? "";
	versionEl.textContent = version;
	// Narrow screens cut the label short; the full value stays in the tooltip
	versionEl.title = version;
}

// Shuffle
document.querySelector(".shuffle-btn")?.addEventListener("click", shuffle);

// Search
const searchInput = document.getElementById("search") as HTMLInputElement;
const searchClearBtn = document.getElementById("search-clear");
if (searchInput) {
	searchInput.addEventListener("input", () => {
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => search(searchInput.value), 200);
		if (searchClearBtn) searchClearBtn.hidden = !searchInput.value;
	});
}
if (searchClearBtn) {
	searchClearBtn.addEventListener("click", () => {
		clearSearchInput();
		search("");
	});
}

// Random
document
	.getElementById("random-btn")
	?.addEventListener("click", () => showRandom());

// Scroll-to-top: show once the intro line has scrolled above the viewport
const scrollTopBtn = document.getElementById("scroll-top");
if (scrollTopBtn && introEl) {
	new IntersectionObserver(([entry]) => {
		if (!entry) return;
		scrollTopBtn.classList.toggle(
			"visible",
			!entry.isIntersecting && entry.boundingClientRect.top < 0,
		);
	}).observe(introEl);
	scrollTopBtn.addEventListener("click", () => {
		window.scrollTo({ top: 0, behavior: "smooth" });
	});
}

// Dark mode toggle
const darkToggleBtn = document.getElementById("dark-toggle");
if (darkToggleBtn) {
	darkToggleBtn.addEventListener("click", () => {
		const isDark =
			document.documentElement.getAttribute("data-theme") === "dark";
		setDarkMode(!isDark);
	});
}

// Restore the saved choice, or follow the system when there is none
applyDarkMode(isDarkMode());
darkQuery.addEventListener("change", (e) => {
	if (savedDarkMode() === null) applyDarkMode(e.matches);
});

// Always-reveal toggle
const revealToggleBtn = document.getElementById("reveal-toggle");
if (revealToggleBtn) {
	revealToggleBtn.addEventListener("click", () => {
		const on = revealToggleBtn.getAttribute("aria-pressed") === "true";
		setAlwaysReveal(!on);
	});
}
setAlwaysReveal(isAlwaysReveal());
