import cron from "node-cron";
import dayjs from "dayjs";
import pool from "./database/db.js";

export function startScheduler(bot) {

    console.log("SCHEDULER INICIADO");

    cron.schedule("* * * * *", async () => {

        try {

            const reminders = await pool.query(
                `
                SELECT
                    reminders.*,
                    users.telegram_id
                FROM reminders
                INNER JOIN users
                    ON users.id = reminders.user_id
                WHERE sent = false
                `
            );

            const now = dayjs();

            for (const reminder of reminders.rows) {

                const reminderTime =
                    dayjs(reminder.reminder_time);

                if (
                    reminderTime.isBefore(now)
                ) {

                    await bot.sendMessage(
                        reminder.telegram_id,
                        `🔔 Recordatorio\n\n${reminder.title}`
                    );

                    await pool.query(
                        `
                        UPDATE reminders
                        SET sent = true
                        WHERE id = $1
                        `,
                        [reminder.id]
                    );

                    console.log(
                        "RECORDATORIO ENVIADO:",
                        reminder.title
                    );
                }
            }

        } catch (error) {

            console.error(
                "ERROR SCHEDULER:",
                error
            );
        }
    });
}