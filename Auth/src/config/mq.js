import { log } from "@capstone/shared";

const QUEUE = "auth_notification_queue";
let connection;
let channel;
let closing = false;

/** Connects in the background. Email alerts are optional, so a queue outage never blocks sign-in. */
export async function connectQueue() {
  if (!process.env.RABBITMQ_URL || closing) return;
  try {
    const { default: amqplib } = await import("amqplib"); // only loaded when alerts are set up
    connection = await amqplib.connect(process.env.RABBITMQ_URL);
    connection.on("error", (error) => log.warn("RabbitMQ error", { reason: error.message }));
    connection.on("close", () => {
      channel = undefined;
      if (!closing) setTimeout(connectQueue, 10_000).unref();
    });
    const created = await connection.createChannel();
    await created.assertQueue(QUEUE, { durable: true });
    channel = created;
    log.info("RabbitMQ connected", { service: "auth" });
  } catch (error) {
    log.warn("RabbitMQ connection failed, retrying", { reason: error.message });
    setTimeout(connectQueue, 10_000).unref();
  }
}

export function sendAuthNotification(message) {
  if (!channel) return false;
  return channel.sendToQueue(QUEUE, Buffer.from(JSON.stringify(message)), { persistent: true });
}

export async function closeQueue() {
  closing = true;
  await connection?.close().catch(() => {});
}
