import amqplib from "amqplib";
import { log } from "@capstone/shared";
import { sendLoginAlert } from "./email.js";

const QUEUE = "auth_notification_queue";
let connection;
let stopping = false;

export async function startConsumer() {
  if (stopping) return;
  try {
    connection = await amqplib.connect(process.env.RABBITMQ_URL);
    connection.on("error", (error) => log.warn("RabbitMQ error", { reason: error.message }));
    connection.on("close", () => {
      if (!stopping) setTimeout(startConsumer, 10_000).unref();
    });

    const channel = await connection.createChannel();
    await channel.assertQueue(QUEUE, { durable: true });
    await channel.prefetch(5);
    await channel.consume(QUEUE, async (message) => {
      if (!message) return;
      try {
        await sendLoginAlert(JSON.parse(message.content.toString()));
        channel.ack(message);
      } catch (error) {
        // Retry once, then drop: one bad message must not block the queue forever.
        log.error("Login alert failed", { error, retry: !message.fields.redelivered });
        channel.nack(message, false, !message.fields.redelivered);
      }
    });
    log.info("RabbitMQ connected", { service: "notification" });
  } catch (error) {
    log.warn("RabbitMQ connection failed, retrying", { reason: error.message });
    setTimeout(startConsumer, 10_000).unref();
  }
}

export async function stopConsumer() {
  stopping = true;
  await connection?.close().catch(() => {});
}
