import "dotenv/config";
import express from "express";
import cors from "cors";
import { Groq } from "groq-sdk";
import TelegramBot from "node-telegram-bot-api";
import pool from "./database/db.js";
import { startScheduler } from "./scheduler.js";

const app = express();

app.use(cors());
app.use(express.json());

console.log("INICIANDO APLICACION...");

const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
});

console.log("GROQ OK");

if (!process.env.TELEGRAM_BOT_TOKEN) {
    throw new Error("TELEGRAM_BOT_TOKEN no configurado");
}

const bot = new TelegramBot(
    process.env.TELEGRAM_BOT_TOKEN,
    { polling: true }
);

console.log("BOT CREADO");

const PORT = process.env.PORT || 3000;

/* =====================================================
   FUNCIONES DE BASE DE DATOS
===================================================== */

async function getOrCreateUser(msg) {

    const telegramId = msg.from.id;
    const nombre = msg.from.first_name || "Daniel";

    let result = await pool.query(
        `
        SELECT *
        FROM users
        WHERE telegram_id = $1
        `,
        [telegramId]
    );

    if (result.rows.length > 0) {
        return result.rows[0];
    }

    result = await pool.query(
        `
        INSERT INTO users
        (telegram_id, nombre)
        VALUES ($1,$2)
        RETURNING *
        `,
        [telegramId, nombre]
    );

    return result.rows[0];
}

/* =====================================================
   RUTA WEB
===================================================== */

app.get("/", (req, res) => {
    res.send("Daniel Assistant AI funcionando");
});

/* =====================================================
   API
===================================================== */

app.post("/ask", async (req, res) => {

    try {

        const question = req.body?.question;

        if (!question) {
            return res.status(400).json({
                error: "Missing question"
            });
        }

        const completion =
            await groq.chat.completions.create({

                model: "llama-3.1-8b-instant",

                messages: [
                    {
                        role: "system",
                        content:
                            "Eres Danicode AI, el asistente personal de Daniel. Responde claro y directo."
                    },
                    {
                        role: "user",
                        content: question
                    }
                ]
            });

        res.json({
            answer:
                completion.choices[0].message.content
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            error: error.message
        });
    }
});

/* =====================================================
   TELEGRAM
===================================================== */

async function analyzeMemory(text) {

    const completion =
        await groq.chat.completions.create({

            model: "llama-3.1-8b-instant",

            messages: [
                {
                    role: "system",
                    content: `
Analiza el mensaje.

Responde únicamente:

SI

o

NO

Debes responder SI únicamente si el mensaje contiene:

- información personal
- estudios
- trabajo
- horarios
- rutinas
- salud
- objetivos
- familia
- gustos
- preferencias

No expliques nada.
`
                },
                {
                    role: "user",
                    content: text
                }
            ]
        });

    return completion
        .choices[0]
        .message
        .content
        .trim()
        .toUpperCase();
}

bot.on("message", async (msg) => {

    try {

        const chatId = msg.chat.id;
        const text = msg.text;

        if (!text) return;

        console.log("MENSAJE:", text);

        const user =
            await getOrCreateUser(msg);

        const memoryDecision =
            await analyzeMemory(text);

        if (memoryDecision === "SI") {

            await pool.query(
                `
        INSERT INTO memories
        (user_id, memory, category)
        VALUES ($1,$2,$3)
        `,
                [
                    user.id,
                    text,
                    "auto"
                ]
            );

            console.log(
                "MEMORIA AUTOMATICA:",
                text
            );
        }

        /* ==========================================
       CREAR RECORDATORIO
        ========================================== */

        if (text.startsWith("/recordatorio ")) {

            const data =
                text.replace("/recordatorio ", "");

            const partes = data.split(" ");

            if (partes.length < 3) {

                await bot.sendMessage(
                    chatId,
                    "Uso:\n/recordatorio YYYY-MM-DD HH:mm Mensaje"
                );

                return;
            }

            const fecha = partes[0];
            const hora = partes[1];

            const titulo =
                partes.slice(2).join(" ");

            const fechaCompleta =
                `${fecha} ${hora}`;

            await pool.query(
                `
        INSERT INTO reminders
        (
            user_id,
            title,
            reminder_time,
            sent
        )
        VALUES
        (
            $1,
            $2,
            $3,
            false
        )
        `,
                [
                    user.id,
                    titulo,
                    fechaCompleta
                ]
            );

            await bot.sendMessage(
                chatId,
                `Recordatorio creado:\n\n${titulo}\n${fechaCompleta}`
            );

            return;
        }

        /* ==========================================
           GUARDAR MEMORIA
        ========================================== */

        if (text.startsWith("/recordar ")) {

            const memory =
                text.replace("/recordar ", "");

            await pool.query(
                `
            INSERT INTO memories
            (user_id, memory, category)
            VALUES ($1,$2,$3)
            `,
                [user.id, memory, "general"]
            );

            await bot.sendMessage(
                chatId,
                "Memoria guardada correctamente."
            );

            return;
        }

        /* ==========================================
           VER MEMORIAS
        ========================================== */

        if (text === "/memorias") {

            const memories =
                await pool.query(
                    `
                    SELECT *
                    FROM memories
                    WHERE user_id = $1
                    ORDER BY created_at DESC
                    LIMIT 20
                    `,
                    [user.id]
                );

            if (
                memories.rows.length === 0
            ) {

                await bot.sendMessage(
                    chatId,
                    "No tengo memorias guardadas."
                );

                return;
            }

            let response =
                "Memorias recientes:\n\n";

            memories.rows.forEach(
                (memory, index) => {

                    response +=
                        `${index + 1}. ${memory.memory}\n`;
                }
            );

            await bot.sendMessage(
                chatId,
                response
            );

            return;
        }

        /* ==========================================
           IA NORMAL
        ========================================== */

        const recentMemories =
            await pool.query(
                `
                SELECT memory
                FROM memories
                WHERE user_id = $1
                ORDER BY created_at DESC
                LIMIT 10
                `,
                [user.id]
            );

        const memoryText =
            recentMemories.rows
                .map(
                    m => `- ${m.memory}`
                )
                .join("\n");

        const completion =
            await groq.chat.completions.create({

                model:
                    "llama-3.1-8b-instant",

                messages: [
                    {
                        role: "system",
                        content: `
Eres Jarvis, el asistente personal de Daniel.

Información conocida:

${memoryText}

Reglas:
- Trata a Daniel con respeto.
- Puedes llamarlo "Señor Daniel".
- Sé organizado y profesional.
- Si no sabes algo, dilo.
- No inventes información.
`
                    },
                    {
                        role: "user",
                        content: text
                    }
                ]
            });

        const answer =
            completion.choices[0]
                .message.content;

        await bot.sendMessage(
            chatId,
            answer
        );

    } catch (error) {

        console.error(
            "ERROR TELEGRAM:",
            error
        );

        await bot.sendMessage(
            msg.chat.id,
            "Ha ocurrido un error temporal."
        );
    }
});

/* =====================================================
   POSTGRES TEST
===================================================== */

(async () => {

    try {

        const result =
            await pool.query(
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

bot.on("polling_error", (error) => {

    console.error(
        "POLLING ERROR:",
        error.message
    );
});

app.listen(PORT, () => {

    console.log(
        `SERVER RUNNING ON PORT ${PORT}`
    );

    startScheduler(bot);
});