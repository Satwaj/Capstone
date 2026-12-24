const { RABBITMQ_URL, EMAIL_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
const enabled = Boolean(RABBITMQ_URL && EMAIL_USER && GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REFRESH_TOKEN);
let consumer;

export default {
  name: "notification",
  async start() {
    if (!enabled) return;
    consumer = await import("./mq.js"); // the email libraries are only loaded when they are needed
    consumer.startConsumer();
  },
  stop: async () => consumer?.stopConsumer(),
};
