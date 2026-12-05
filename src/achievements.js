// Interactive scene achievements dock (bottom-right, aligned with #nav-back).
export const ACHIEVEMENTS = [
  { id: 'lamp',     title: '灯泡坏了？', hint: '灯泡' },
  { id: 'snow',     title: '雪的痕迹',   hint: '积雪' },
  { id: 'guigui',   title: '起来干活！', hint: '机器人' },
  { id: 'can',      title: '倒也倒也',   hint: '易拉罐' },
  { id: 'radio',    title: '来首小曲',   hint: '收音机' },
  { id: 'cat',      title: '喵喵喵喵？', hint: '小猫' },
  { id: 'bird',     title: '莫挨老鸟',   hint: '鸽子' },
  { id: 'puddle',   title: '泛起涟漪',   hint: '水花' },
  { id: 'coin',     title: '投币快乐！', hint: '投币' },
  { id: 'buy',      title: '首次优惠！', hint: '购买' },
  { id: 'knob',     title: '随便来个',   hint: '旋钮' },
  { id: 'mailbox',  title: '了解一下',   hint: '邮箱' },
  { id: 'envelope', title: '来自作者',   hint: '信封' },
  { id: 'tape',     title: '定制一曲',   hint: '磁带' },
  { id: 'dayNight', title: '日夜转换',   hint: '昼夜' },
  { id: 'weather',  title: '雨中雪',     hint: '雨雪' },
  { id: 'reset',    title: '重置世界',   hint: '重置' },
];

export function createAchievements({ onActivity = () => {} } = {}) {
  const unlocked = new Set();
  const rows = new Map();
  let open = false;
  let glowTimer = 0;
  let toastTimer = 0;

  const root = document.createElement('aside');
  root.id = 'achievements';
  root.setAttribute('aria-label', '交互成就');
  root.setAttribute('translate', 'no');

  // Floating micro-caption that appears and fades when an achievement triggers.
  const toast = document.createElement('div');
  toast.className = 'ach-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');

  // Vertical list panel rising cleanly above the bottom-right icon.
  const panel = document.createElement('div');
  panel.className = 'ach-panel';
  panel.hidden = true;

  const head = document.createElement('div');
  head.className = 'ach-head';
  const headTitle = document.createElement('span');
  headTitle.className = 'ach-head-title';
  headTitle.textContent = '交互成就';
  const counter = document.createElement('span');
  counter.className = 'ach-count';
  counter.textContent = `0 / ${ACHIEVEMENTS.length}`;
  head.append(headTitle, counter);

  const list = document.createElement('ul');
  list.className = 'ach-list';
  for (const item of ACHIEVEMENTS) {
    const li = document.createElement('li');
    li.className = 'ach-row';
    li.dataset.id = item.id;

    const dot = document.createElement('i');
    dot.className = 'ach-dot';

    const title = document.createElement('span');
    title.className = 'ach-title';
    title.textContent = item.title;

    const hint = document.createElement('em');
    hint.className = 'ach-hint';
    hint.textContent = item.hint;

    li.append(dot, title, hint);
    list.append(li);
    rows.set(item.id, li);
  }
  panel.append(head, list);

  // Bottom-right icon button (refined trophy/star crest SVG matching the editorial UI).
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'ach-trigger';
  trigger.title = '交互成就';
  trigger.setAttribute('aria-label', `交互成就 0/${ACHIEVEMENTS.length}`);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8 4.5h8v5.2a4 4 0 0 1-8 0V4.5Z"/>
    <path d="M8 6.5H5.2a1.2 1.2 0 0 0-1.2 1.2c0 2.1 1.4 3.6 3.7 3.8"/>
    <path d="M16 6.5h2.8a1.2 1.2 0 0 1 1.2 1.2c0 2.1-1.4 3.6-3.7 3.8"/>
    <path d="M12 13.7v4.1M8.8 19.5h6.4M10 17.8h4"/>
  </svg>`;

  root.append(toast, panel, trigger);
  document.body.append(root);

  function setOpen(next) {
    open = next;
    panel.hidden = !open;
    root.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    onActivity();
    setOpen(!open);
  });

  // Close vertical panel when clicking elsewhere on the page.
  document.addEventListener('click', (e) => {
    if (!open) return;
    if (root.contains(e.target)) return;
    setOpen(false);
  });

  let pendingNotice = null;
  function showNotice(item) {
    // Pulse the bottom-right UI icon glow.
    clearTimeout(glowTimer);
    trigger.classList.remove('is-glowing');
    void trigger.offsetWidth;
    trigger.classList.add('is-glowing');
    glowTimer = setTimeout(() => trigger.classList.remove('is-glowing'), 1800);

    // Show the floating micro-caption and fade it out cleanly.
    clearTimeout(toastTimer);
    toast.textContent = `✦ ${item.title}`;
    toast.classList.remove('is-visible');
    void toast.offsetWidth;
    toast.classList.add('is-visible');
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2500);
  }

  function triggerAchievement(id) {
    if (unlocked.has(id)) return;
    const item = ACHIEVEMENTS.find((a) => a.id === id);
    if (!item) return;

    unlocked.add(id);
    const row = rows.get(id);
    if (row) {
      row.classList.add('is-done', 'just-unlocked');
      setTimeout(() => row.classList.remove('just-unlocked'), 1100);
    }
    counter.textContent = `${unlocked.size} / ${ACHIEVEMENTS.length}`;
    trigger.setAttribute('aria-label', `交互成就 ${unlocked.size}/${ACHIEVEMENTS.length}`);
    if (unlocked.size === ACHIEVEMENTS.length) root.classList.add('all-done');

    // If unlocked during a scene reset/intro (e.g. 重置世界), show the glow & toast once HUD fades back in.
    if (document.body.classList.contains('island-intro') || document.body.classList.contains('scene-resetting')) {
      pendingNotice = item;
      return;
    }
    showNotice(item);
  }

  return {
    unlock: triggerAchievement,
    flushPending() {
      if (!pendingNotice) return;
      if (document.body.classList.contains('island-intro') || document.body.classList.contains('scene-resetting')) return;
      const item = pendingNotice;
      pendingNotice = null;
      showNotice(item);
    },
    close: () => setOpen(false),
    get count() { return unlocked.size; },
    get total() { return ACHIEVEMENTS.length; },
  };
}
