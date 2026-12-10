import { cleanupChatEphemeralData, handleChatRequest, scheduledChatTasks } from './router.mjs';

export default {
  async fetch(request, env, context) {
    const chatResponse = await handleChatRequest(request, env, context);
    if (chatResponse) return chatResponse;
    return env.ASSETS.fetch(request);
  },

  scheduled(controller, env, context) {
    if (controller.cron === '* * * * *') {
      scheduledChatTasks(env, context);
      return;
    }
    context.waitUntil(cleanupChatEphemeralData(env));
  }
};
