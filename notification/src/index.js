import { emailConfigured } from "./email.js";
import { startConsumer, stopConsumer } from "./mq.js";

const enabled = () => Boolean(process.env.RABBITMQ_URL) && emailConfigured();

export default {
  name: "notification",
  async start() {
    if (enabled()) startConsumer();
  },
  stop: stopConsumer,
};
