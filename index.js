import "dotenv/config";
import express from "express";
import cors from "cors";
import { Groq } from "groq-sdk";

const app = express();

app.use(cors());
app.use(express.json());

const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
});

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

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`SERVER RUNNING ON PORT ${PORT}`);
});