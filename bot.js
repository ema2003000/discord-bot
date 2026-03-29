const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require("discord.js");
const fs = require("fs");
const path = require("path");

const TOKEN = process.env.TOKEN;
const CHANNEL_ID = "738472087613734943";

const QUIZ_INTERVAL_MS = 60 * 60 * 1000;
const ANSWER_TIME_MS = 90 * 1000;

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const SCORES_FILE = path.join(__dirname, "scores.json");

function loadScores() {
  try {
    if (!fs.existsSync(SCORES_FILE)) return {};
    return JSON.parse(fs.readFileSync(SCORES_FILE, "utf8"));
  } catch (error) {
    console.error("Errore caricando scores.json:", error);
    return {};
  }
}

function saveScores(scores) {
  try {
    fs.writeFileSync(SCORES_FILE, JSON.stringify(scores, null, 2), "utf8");
  } catch (error) {
    console.error("Errore salvando scores.json:", error);
  }
}

const scores = loadScores();

const quizQuestions = [
  {
    type: "quiz",
    difficulty: "facile",
    question: "Qual è la capitale d'Italia?",
    answer: "roma",
    hint: "È anche la città del Colosseo.",
  },
  {
    type: "quiz",
    difficulty: "facile",
    question: "Quanto fa 7 x 8?",
    answer: "56",
    hint: "È maggiore di 50 ma minore di 60.",
  },
  {
    type: "quiz",
    difficulty: "media",
    question: "Chi ha scritto la Divina Commedia?",
    answer: "dante",
    hint: "Il suo cognome è Alighieri.",
  },
  {
    type: "quiz",
    difficulty: "difficile",
    question: "Quale gas respirano principalmente le piante per la fotosintesi?",
    answer: "anidride carbonica",
    hint: "Si abbrevia spesso come CO2.",
  },
  {
    type: "word",
    difficulty: "facile",
    description:
      "Animale che abbaia ed è considerato il migliore amico dell'uomo.",
    answer: "cane",
    hint: "Ha quattro zampe e spesso scodinzola.",
  },
  {
    type: "word",
    difficulty: "media",
    description:
      "Oggetto che usi per sapere l'ora e che puoi portare al polso.",
    answer: "orologio",
    hint: "Può essere analogico o digitale.",
  },
  {
    type: "word",
    difficulty: "difficile",
    description:
      "Fenomeno atmosferico con lampi, tuoni e pioggia intensa.",
    answer: "temporale",
    hint: "Di solito arriva con nuvole molto scure.",
  },
];

let activeGame = null;
let gameTimeout = null;
let quizInterval = null;

function normalizeText(text) {
  return text.toLowerCase().trim().replace(/\s+/g, " ");
}

function getRandomItem(array) {
  return array[Math.floor(Math.random() * array.length)];
}

function addPoint(userId) {
  scores[userId] = (scores[userId] || 0) + 1;
  saveScores(scores);
  return scores[userId];
}

function getLeaderboard(limit = 10) {
  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function buildButtons(disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("game_hint")
        .setLabel("Hint")
        .setEmoji("💡")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId("game_mypoints")
        .setLabel("I miei punti")
        .setEmoji("📊")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId("game_leaderboard")
        .setLabel("Classifica")
        .setEmoji("🏆")
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled)
    ),
  ];
}

function buildQuizOrWordGame() {
  const q = getRandomItem(quizQuestions);

  if (q.type === "quiz") {
    return {
      mode: "quiz",
      difficulty: q.difficulty,
      prompt:
        `🧠 **QUIZ TIME!**\n` +
        `Difficoltà: **${q.difficulty}**\n` +
        `${q.question}\n\n` +
        `Avete **1 minuto e 30 secondi** per rispondere.`,
      answer: normalizeText(q.answer),
      revealAnswer: q.answer,
      hintText: q.hint,
      hintCount: 0,
      messageId: null,
    };
  }

  return {
    mode: "word",
    difficulty: q.difficulty,
    prompt:
      `🔤 **INDOVINA LA PAROLA**\n` +
      `Difficoltà: **${q.difficulty}**\n` +
      `Descrizione: ${q.description}\n\n` +
      `Avete **1 minuto e 30 secondi** per rispondere.`,
    answer: normalizeText(q.answer),
    revealAnswer: q.answer,
    hintText: q.hint,
    hintCount: 0,
    messageId: null,
  };
}

function buildNumberGame() {
  const number = Math.floor(Math.random() * 101);

  return {
    mode: "number",
    difficulty: "variabile",
    prompt:
      `🎲 **INDOVINA IL NUMERO**\n` +
      `Ho scelto un numero casuale tra **0 e 100**.\n\n` +
      `Avete **1 minuto e 30 secondi** per rispondere.`,
    answer: String(number),
    revealAnswer: String(number),
    hintData: {
      parity: number % 2 === 0 ? "pari" : "dispari",
      low: Math.max(0, number - 10),
      high: Math.min(100, number + 10),
    },
    hintCount: 0,
    messageId: null,
  };
}

function buildRandomGame() {
  const roll = Math.random();
  if (roll < 0.35) return buildNumberGame();
  return buildQuizOrWordGame();
}

function getHintText() {
  if (!activeGame) {
    return "Non c'è nessun minigioco attivo al momento.";
  }

  if (activeGame.mode === "number") {
    activeGame.hintCount += 1;

    if (activeGame.hintCount === 1) {
      return `💡 Suggerimento: il numero è **${activeGame.hintData.parity}**.`;
    }

    if (activeGame.hintCount === 2) {
      return `💡 Suggerimento: il numero è tra **${activeGame.hintData.low}** e **${activeGame.hintData.high}**.`;
    }

    return "💡 Avete già ricevuto tutti i suggerimenti disponibili per questo numero.";
  }

  activeGame.hintCount += 1;

  if (activeGame.hintCount === 1) {
    return `💡 Suggerimento: ${activeGame.hintText}`;
  }

  const answer = activeGame.revealAnswer;
  const firstLetter = answer.charAt(0).toUpperCase();
  return `💡 Altro suggerimento: la risposta inizia con **${firstLetter}**.`;
}

async function disableGameButtons(channel) {
  if (!activeGame || !activeGame.messageId) return;

  try {
    const msg = await channel.messages.fetch(activeGame.messageId);
    await msg.edit({
      components: buildButtons(true),
    });
  } catch (error) {
    console.error("Errore nel disattivare i pulsanti:", error);
  }
}

async function endGameTimeout(channel) {
  if (!activeGame) return;

  await disableGameButtons(channel);

  await channel.send(
    `⏰ **Tempo scaduto!**\nLa risposta corretta era: **${activeGame.revealAnswer}**\n\n⏳ Il prossimo minigioco inizierà tra 1 ora!`
  );

  activeGame = null;
  gameTimeout = null;
}

async function startNewGame() {
  try {
    const channel = await client.channels.fetch(CHANNEL_ID);
    if (!channel) {
      console.log("Canale non trovato.");
      return;
    }

    if (activeGame) {
      await disableGameButtons(channel);
      await channel.send(
        `⌛ Il minigioco precedente è scaduto.\nLa risposta corretta era: **${activeGame.revealAnswer}**`
      );
      activeGame = null;
    }

    if (gameTimeout) {
      clearTimeout(gameTimeout);
      gameTimeout = null;
    }

    activeGame = buildRandomGame();

    const sentMessage = await channel.send({
      content: activeGame.prompt,
      components: buildButtons(false),
    });

    activeGame.messageId = sentMessage.id;

    console.log(
      "Nuovo minigioco inviato:",
      activeGame.mode,
      "- risposta:",
      activeGame.revealAnswer
    );

    gameTimeout = setTimeout(async () => {
      await endGameTimeout(channel);
    }, ANSWER_TIME_MS);
  } catch (error) {
    console.error("Errore nell'avvio del minigioco:", error);
  }
}

client.once("clientReady", async () => {
  console.log(`Bot online come ${client.user.tag}`);

  await startNewGame();

  quizInterval = setInterval(async () => {
    await startNewGame();
  }, 60 * 60 * 1000);
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isButton()) return;

  const customId = interaction.customId;

  if (customId === "game_hint") {
    const hint = getHintText();
    await interaction.reply({
      content: hint,
      ephemeral: false,
    });
    return;
  }

  if (customId === "game_mypoints") {
    const myScore = scores[interaction.user.id] || 0;
    await interaction.reply({
      content: `📊 ${interaction.user}, hai **${myScore}** punti totali.`,
      ephemeral: true,
    });
    return;
  }

  if (customId === "game_leaderboard") {
    const leaderboard = getLeaderboard(10);

    if (leaderboard.length === 0) {
      await interaction.reply({
        content: "🏆 Nessun punteggio ancora.",
        ephemeral: true,
      });
      return;
    }

    const text = leaderboard
      .map(([id, score], index) => `${index + 1}. <@${id}> - ${score} punti`)
      .join("\n");

    await interaction.reply({
      content: `🏆 **Classifica minigiochi**\n${text}`,
      ephemeral: true,
    });
    return;
  }
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (!activeGame) return;

  const content = normalizeText(message.content);
  if (content !== activeGame.answer) return;

  const channel = message.channel;

  if (gameTimeout) {
    clearTimeout(gameTimeout);
    gameTimeout = null;
  }

  await disableGameButtons(channel);

  const totalPoints = addPoint(message.author.id);

  await message.reply(
    `🎉 Congratulazioni ${message.author}!\n` +
      `Hai indovinato la risposta corretta: **${activeGame.revealAnswer}**\n` +
      `Hai guadagnato **1 punto** e ora ne hai **${totalPoints}**.\n\n⏳ Il prossimo minigioco inizierà tra 1 ora!`
  );

  activeGame = null;
});

client.login(TOKEN);