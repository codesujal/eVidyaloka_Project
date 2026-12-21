import { Chat } from "../models/Chat.js";

function buildExchange(input, generated, attachment = null) {
  const { provider, ...output } = generated;
  const userMsg = { role: "user", input };
  if (attachment) userMsg.attachment = attachment;

  return [
    userMsg,
    { role: "assistant", output, provider },
  ];
}

class ChatRepository {
  createWithFirstExchange({
    userId,
    title,
    level,
    language,
    input,
    attachment,
    generated,
  }) {
    return Chat.create({
      userId,
      title,
      level,
      language,
      messages: buildExchange(input, generated, attachment),
    });
  }

  listByUser(userId, limit = 50) {
    return Chat.find({ userId })
      .select("title level language createdAt updatedAt")
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean();
  }

  findByIdForUser(chatId, userId) {
    return Chat.findOne({ _id: chatId, userId }).lean();
  }

  appendExchange(chatId, userId, { input, attachment, generated }) {
    return Chat.findOneAndUpdate(
      { _id: chatId, userId },
      { $push: { messages: { $each: buildExchange(input, generated, attachment) } } },
      { returnDocument: "after", runValidators: true }
    ).lean();
  }

  deleteByIdForUser(chatId, userId) {
    return Chat.findOneAndDelete({ _id: chatId, userId }).lean();
  }
}

export const chatRepository = new ChatRepository();
