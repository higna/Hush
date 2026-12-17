type OfflineBotReplyInput = {
  isSpy: boolean;
  message: string;
  context: string[];
};

export function offlineBotReply({ isSpy, message, context }: OfflineBotReplyInput) {
  const text = message.toLowerCase();
  const recentDiscussion = context.slice(-6).join(' ').toLowerCase();
  const accusation = /spy|suspect|suspicious|lying|lie|trust|guilty|vote for/.test(text);
  const clueQuestion = /what|where|when|how|describe|clue|word|think/.test(text);

  if (accusation) {
    return isSpy
      ? 'That is fair to ask. I am trying to connect the clues too. Which detail made you lean that way?'
      : 'I can see why you are asking. One unusual answer might not be enough, though. What clue stood out to you?';
  }
  if (clueQuestion) {
    return isSpy
      ? 'I am working from the same clues as everyone else. Has anything sounded consistent so far?'
      : 'The clues seem to fit together, but I do not want to make it too easy. What did the last answer suggest?';
  }
  if (recentDiscussion.includes('clue') || recentDiscussion.includes('think')) {
    return isSpy
      ? 'I am still weighing what everyone has said. Did anyone else notice the same thing?'
      : 'I have been comparing that with the other clues. What do you make of the answers so far?';
  }
  return isSpy
    ? 'I am listening to everyone and trying to piece this together. What do you think the clues point to?'
    : 'That is interesting. I am comparing it with what everyone else has said. What stood out to you?';
}
