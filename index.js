import "dotenv/config";
import express from "express";
import cors from "cors";
import { Groq } from "groq-sdk";
import TelegramBot from "node-telegram-bot-api";
import pool from "./database/db.js";

const app = express();

app.use(cors());
app.use(express.json());

console.log("INICIANDO APLICACION...");

const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
});

console.log("GROQ OK");

console.log(
    "TOKEN TELEGRAM:",
    process.env.TELEGRAM_BOT_TOKEN
        ? "ENCONTRADO"
        : "NO ENCONTRADO"
);

if (!process.env.TELEGRAM_BOT_TOKEN) {
    throw new Error("TELEGRAM_BOT_TOKEN no configurado");
}

const bot = new TelegramBot(
    process.env.TELEGRAM_BOT_TOKEN,
    { polling: true }
);

console.log("BOT CREADO");

// Ruta de prueba
app.get("/", (req, res) => {
    res.send("Daniel Assistant AI funcionando");
});

// Ruta del asistente
app.post("/ask", async (req, res) => {
    try {
        const question = req.body?.question;

        if (!question) {
            return res.status(400).json({
                error: "Missing question",
            });
        }

        console.log("PREGUNTA API:", question);

        const completion = await groq.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: [
                {
                    role: "system",
                    content:
                        "Eres Danicode AI, el asistente personal de Daniel. Responde de forma útil, clara y directa.",
                },
                {
                    role: "user",
                    content: question,
                },
            ],
        });

        res.json({
            answer: completion.choices[0].message.content,
        });

    } catch (error) {
        console.error("GROQ ERROR:", error);

        res.status(500).json({
            error: error.message,
        });
    }
});

// Telegram
bot.on("message", async (msg) => {
    console.log("MENSAJE RECIBIDO:", msg.text);

    try {
        const chatId = msg.chat.id;
        const question = msg.text;

        if (!question) return;

        const completion = await groq.chat.completions.create({
            model: "llama-3.1-8b-instant",
            messages: [
                {
                    role: "system",
                    content:
                        "Eres Danicode AI, el asistente personal de Daniel. Responde de forma útil, clara y directa.",
                },
                {
                    role: "user",
                    content: question,
                },
            ],
        });

        const answer =
            completion.choices[0].message.content;

        console.log("RESPUESTA GENERADA");

        await bot.sendMessage(chatId, answer);

        console.log("RESPUESTA ENVIADA");

    } catch (error) {
        console.error("TELEGRAM ERROR:", error);
    }
});

bot.on("polling_error", (error) => {
    console.error("POLLING ERROR:", error.message);
});

const PORT = process.env.PORT || 3000;

(async () => {
    try {
        const result = await pool.query(
            "SELECT NOW()"
        );

        console.log(
            "POSTGRES CONECTADO:",
            result.rows[0]
        );
    } catch (error) {
        console.error(
            "ERROR POSTGRES:",
            error
        );
    }
})();

app.listen(PORT, () => {
    console.log(`SERVER RUNNING ON PORT ${PORT}`);
});