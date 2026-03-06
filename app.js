/* ================================================================
   Ollama Chatbot UI  –  app.js
   Features: chat (streaming), file upload, chat history, hangman game
   ================================================================ */

// ── State ────────────────────────────────────────────────────────
const state = {
  sessions: JSON.parse(localStorage.getItem('ollama_sessions') || '[]'),
  currentId: null,
  files: [],          // {name, content}
  streaming: false,
};

// ── DOM refs ─────────────────────────────────────────────────────
const messagesEl   = document.getElementById('messages');
const userInput    = document.getElementById('userInput');
const sendBtn      = document.getElementById('sendBtn');
const fileInput    = document.getElementById('fileInput');
const filePreview  = document.getElementById('filePreview');
const fileList     = document.getElementById('fileList');
const clearFiles   = document.getElementById('clearFiles');
const attachBtn    = document.getElementById('attachBtn');
const modelSelect  = document.getElementById('modelSelect');
const serverUrl    = document.getElementById('serverUrl');
const fetchModels  = document.getElementById('fetchModelsBtn');
const historyList  = document.getElementById('chatHistory');
const newChatBtn   = document.getElementById('newChatBtn');
const sidebarToggle= document.getElementById('sidebarToggle');
const sidebar      = document.getElementById('sidebar');

// Sidebar tabs
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.tab + 'Tab').classList.add('active');
  });
});

// Sidebar toggle
sidebarToggle.addEventListener('click', () => sidebar.classList.toggle('collapsed'));

// ── Sessions / History ───────────────────────────────────────────
function saveState() {
  localStorage.setItem('ollama_sessions', JSON.stringify(state.sessions));
}

function currentSession() {
  return state.sessions.find(s => s.id === state.currentId) || null;
}

function createSession() {
  const id = Date.now().toString();
  const session = { id, title: 'Nieuw gesprek', messages: [], created: Date.now() };
  state.sessions.unshift(session);
  state.currentId = id;
  saveState();
  renderHistory();
  renderMessages([]);
  return session;
}

function loadSession(id) {
  state.currentId = id;
  const s = currentSession();
  renderMessages(s ? s.messages : []);
  renderHistory();
}

function deleteSession(id) {
  state.sessions = state.sessions.filter(s => s.id !== id);
  if (state.currentId === id) {
    state.currentId = null;
    renderMessages([]);
  }
  saveState();
  renderHistory();
}

function addMessageToSession(role, content, files) {
  let s = currentSession();
  if (!s) s = createSession();
  s.messages.push({ role, content, files: files || [], ts: Date.now() });
  if (s.messages.length === 2 && role === 'assistant') {
    s.title = s.messages[0].content.slice(0, 40) + (s.messages[0].content.length > 40 ? '…' : '');
  }
  saveState();
  renderHistory();
}

function renderHistory() {
  if (state.sessions.length === 0) {
    historyList.innerHTML = '<p class="empty-hint">Nog geen gesprekken.</p>';
    return;
  }
  historyList.innerHTML = state.sessions.map(s => `
    <div class="history-item ${s.id === state.currentId ? 'active' : ''}" data-id="${s.id}">
      <span class="history-item-title">${escHtml(s.title)}</span>
      <button class="history-item-delete" data-del="${s.id}" title="Verwijder">✕</button>
    </div>
  `).join('');

  historyList.querySelectorAll('.history-item').forEach(item => {
    item.addEventListener('click', e => {
      if (e.target.dataset.del) return;
      loadSession(item.dataset.id);
    });
  });

  historyList.querySelectorAll('.history-item-delete').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      deleteSession(btn.dataset.del);
    });
  });
}

// ── Render messages ───────────────────────────────────────────────
function renderMessages(messages) {
  if (messages.length === 0) {
    messagesEl.innerHTML = `
      <div class="welcome">
        <div class="welcome-icon">🤖</div>
        <h2>Hallo! Ik ben je Ollama assistent.</h2>
        <p>Stel een vraag, upload een bestand of speel een spel in het zijpaneel.</p>
      </div>`;
    return;
  }
  messagesEl.innerHTML = messages.map(m => buildBubble(m.role, m.content, m.files)).join('');
  scrollBottom();
}

function buildBubble(role, content, files) {
  const isUser = role === 'user';
  const avatar  = isUser ? '👤' : '🤖';
  const name    = isUser ? 'Jij' : 'Assistent';
  const filesHtml = files && files.length
    ? `<div class="msg-files">${files.map(f => `<span class="msg-file-tag">📄 ${escHtml(f)}</span>`).join('')}</div>`
    : '';
  return `
    <div class="message ${role}">
      <div class="msg-avatar">${avatar}</div>
      <div class="msg-body">
        <span class="msg-name">${name}</span>
        <div class="msg-bubble">${formatContent(content)}</div>
        ${filesHtml}
      </div>
    </div>`;
}

function appendBubble(role, content, files) {
  // Remove welcome screen if present
  const welcome = messagesEl.querySelector('.welcome');
  if (welcome) welcome.remove();

  const div = document.createElement('div');
  div.innerHTML = buildBubble(role, content, files);
  messagesEl.appendChild(div.firstElementChild);
  scrollBottom();
}

function appendTypingIndicator() {
  const welcome = messagesEl.querySelector('.welcome');
  if (welcome) welcome.remove();

  const el = document.createElement('div');
  el.className = 'message assistant';
  el.id = 'typing';
  el.innerHTML = `
    <div class="msg-avatar">🤖</div>
    <div class="msg-body">
      <span class="msg-name">Assistent</span>
      <div class="msg-bubble">
        <div class="typing-indicator">
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
          <div class="typing-dot"></div>
        </div>
      </div>
    </div>`;
  messagesEl.appendChild(el);
  scrollBottom();
  return el;
}

function updateTypingBubble(el, text) {
  el.querySelector('.msg-bubble').innerHTML = formatContent(text);
  scrollBottom();
}

function formatContent(text) {
  // Simple markdown-ish: code blocks, inline code, bold, italic
  return escHtml(text)
    .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scrollBottom() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

// ── File Handling ────────────────────────────────────────────────
attachBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async () => {
  const files = Array.from(fileInput.files);
  for (const f of files) {
    if (state.files.find(x => x.name === f.name)) continue;
    const content = await readFileText(f);
    state.files.push({ name: f.name, content });
  }
  fileInput.value = '';
  renderFilePreviews();
});

clearFiles.addEventListener('click', () => {
  state.files = [];
  renderFilePreviews();
});

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

function renderFilePreviews() {
  if (state.files.length === 0) {
    filePreview.style.display = 'none';
    fileList.innerHTML = '';
    return;
  }
  filePreview.style.display = 'flex';
  fileList.innerHTML = state.files.map((f, i) => `
    <div class="file-tag">
      📄 ${escHtml(f.name)}
      <span class="remove-file" data-i="${i}">✕</span>
    </div>`).join('');

  fileList.querySelectorAll('.remove-file').forEach(btn => {
    btn.addEventListener('click', () => {
      state.files.splice(Number(btn.dataset.i), 1);
      renderFilePreviews();
    });
  });
}

// ── Fetch available models ────────────────────────────────────────
fetchModels.addEventListener('click', async () => {
  const base = serverUrl.value.trim().replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/api/tags`);
    const data = await res.json();
    const models = (data.models || []).map(m => m.name);
    if (models.length) {
      modelSelect.innerHTML = models.map(m => `<option value="${m}">${m}</option>`).join('');
    } else {
      alert('Geen modellen gevonden.');
    }
  } catch (e) {
    alert('Kon modellen niet ophalen: ' + e.message);
  }
});

// ── Textarea auto-resize ─────────────────────────────────────────
userInput.addEventListener('input', () => {
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 160) + 'px';
});

userInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

sendBtn.addEventListener('click', sendMessage);

// ── Send Message ─────────────────────────────────────────────────
async function sendMessage() {
  if (state.streaming) return;
  const text = userInput.value.trim();
  if (!text && state.files.length === 0) return;

  // Build prompt: prepend file contents
  let prompt = text;
  const attachedNames = state.files.map(f => f.name);
  if (state.files.length > 0) {
    const fileContext = state.files.map(f =>
      `=== Bestand: ${f.name} ===\n${f.content}`
    ).join('\n\n');
    prompt = `${fileContext}\n\n${text}`;
  }

  // Add user message to UI and session
  if (!state.currentId) createSession();
  appendBubble('user', text, attachedNames);
  addMessageToSession('user', text, attachedNames);

  // Clear input + files
  userInput.value = '';
  userInput.style.height = 'auto';
  state.files = [];
  renderFilePreviews();

  // Disable send
  state.streaming = true;
  sendBtn.disabled = true;

  // Build messages array for Ollama
  const session = currentSession();
  const history = (session?.messages || []).slice(0, -1).map(m => ({
    role: m.role,
    content: m.content,
  }));

  const payload = {
    model: modelSelect.value,
    messages: [...history, { role: 'user', content: prompt }],
    stream: true,
  };

  const typingEl = appendTypingIndicator();
  let fullResponse = '';

  try {
    const base = serverUrl.value.trim().replace(/\/$/, '');
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      // Each line is a JSON object
      for (const line of chunk.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed);
          if (obj.message?.content) {
            fullResponse += obj.message.content;
            updateTypingBubble(typingEl, fullResponse);
          }
          if (obj.done) break;
        } catch (_) { /* partial JSON, skip */ }
      }
    }
  } catch (err) {
    fullResponse = `Fout bij verbinding met Ollama: ${err.message}\n\nControleer of Ollama actief is op ${serverUrl.value}`;
    updateTypingBubble(typingEl, fullResponse);
  }

  // Remove typing indicator id so it stays as a real message
  typingEl.removeAttribute('id');
  addMessageToSession('assistant', fullResponse, []);

  state.streaming = false;
  sendBtn.disabled = false;
  userInput.focus();
}

// ── New chat ─────────────────────────────────────────────────────
newChatBtn.addEventListener('click', () => {
  createSession();
});

// ── Hangman Game ─────────────────────────────────────────────────
const WORDS = [
  'programmeren', 'javascript', 'computer', 'algoritme', 'variabele',
  'functie', 'database', 'browser', 'netwerk', 'protocol',
  'keyboard', 'monitor', 'software', 'hardware', 'internet',
  'beveiliging', 'encryptie', 'compiler', 'terminal', 'server',
  'kloksnelheid', 'geheugen', 'processor', 'schijf', 'wachtwoord',
];

const game = {
  word: '',
  guessed: new Set(),
  wrong: [],
  maxWrong: 7,
  score: parseInt(localStorage.getItem('hangman_score') || '0', 10),
  over: false,
};

const gameWordDisplay = document.getElementById('gameWordDisplay');
const gameLetters    = document.getElementById('gameLetters');
const gameInput      = document.getElementById('gameInput');
const guessBtn       = document.getElementById('guessBtn');
const newGameBtn     = document.getElementById('newGameBtn');
const gameMessage    = document.getElementById('gameMessage');
const gameWrongEl    = document.getElementById('wrongLetters');
const gameScoreEl    = document.getElementById('gameScore');

function startNewGame() {
  game.word    = WORDS[Math.floor(Math.random() * WORDS.length)];
  game.guessed = new Set();
  game.wrong   = [];
  game.over    = false;
  gameInput.value = '';
  gameMessage.textContent = '';
  gameMessage.className = 'game-message';
  renderGame();
}

function renderGame() {
  // Word display
  gameWordDisplay.textContent = game.word
    .split('')
    .map(c => game.guessed.has(c) ? c : '_')
    .join(' ');

  // Letter buttons
  gameLetters.innerHTML = 'abcdefghijklmnopqrstuvwxyz'.split('').map(l => {
    const isGuessed = game.guessed.has(l);
    const isCorrect = isGuessed && game.word.includes(l);
    const isWrong   = isGuessed && !game.word.includes(l);
    return `<button
      class="game-letter-btn ${isCorrect ? 'correct' : ''} ${isWrong ? 'wrong' : ''}"
      data-letter="${l}"
      ${isGuessed || game.over ? 'disabled' : ''}
    >${l}</button>`;
  }).join('');

  gameLetters.querySelectorAll('.game-letter-btn:not(:disabled)').forEach(btn => {
    btn.addEventListener('click', () => guessLetter(btn.dataset.letter));
  });

  // Wrong letters
  gameWrongEl.textContent = game.wrong.join(', ') + ` (${game.wrong.length}/${game.maxWrong})`;

  // Score
  gameScoreEl.textContent = game.score;
  localStorage.setItem('hangman_score', game.score);
}

function guessLetter(letter) {
  if (game.over || game.guessed.has(letter)) return;
  game.guessed.add(letter);

  if (!game.word.includes(letter)) {
    game.wrong.push(letter);
  }

  const won  = game.word.split('').every(c => game.guessed.has(c));
  const lost = game.wrong.length >= game.maxWrong;

  if (won) {
    game.over = true;
    game.score += 10;
    gameMessage.textContent = `Gewonnen! Het woord was "${game.word}" 🎉 (+10 punten)`;
    gameMessage.className = 'game-message win';
    gameWordDisplay.textContent = game.word.split('').join(' ');
  } else if (lost) {
    game.over = true;
    gameMessage.textContent = `Verloren! Het woord was "${game.word}" 😞`;
    gameMessage.className = 'game-message lose';
    gameWordDisplay.textContent = game.word.split('').join(' ');
  }

  renderGame();
}

guessBtn.addEventListener('click', () => {
  const l = gameInput.value.trim().toLowerCase();
  if (/^[a-z]$/.test(l)) {
    guessLetter(l);
    gameInput.value = '';
  }
  gameInput.focus();
});

gameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') guessBtn.click();
});

newGameBtn.addEventListener('click', startNewGame);

// ── Init ─────────────────────────────────────────────────────────
renderHistory();

if (state.sessions.length > 0) {
  loadSession(state.sessions[0].id);
} else {
  renderMessages([]);
}

startNewGame();
