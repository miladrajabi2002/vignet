import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  agentChannelFindFirst: vi.fn(),
  agentChannelUpdate: vi.fn(),
  agentChannelCount: vi.fn(),
  conversationFindFirst: vi.fn(),
  conversationFindUnique: vi.fn(),
  conversationUpdate: vi.fn(),
  conversationUpdateMany: vi.fn(),
  messageFindFirst: vi.fn(),
  workspaceFindUnique: vi.fn(),
  transaction: vi.fn(),
  parseUpdate: vi.fn(),
  sendText: vi.fn(),
  getVoiceUrl: vi.fn(),
  transcribeAudio: vi.fn(),
  downloadAudio: vi.fn(),
  isMarketingOptOutMessage: vi.fn(),
  fixedReply: vi.fn(),
  resolveInboundContact: vi.fn(),
  generateReply: vi.fn(),
  loadAutomationPolicy: vi.fn(),
  willAutomationHandle: vi.fn(),
  willAutomationSilentlyIgnore: vi.fn(),
  commentDmThread: vi.fn(),
  runAutomation: vi.fn(),
  shouldAgentReply: vi.fn(),
  claimInboundEvent: vi.fn(),
  markEffectsCommitted: vi.fn(),
  completeInboundEvent: vi.fn(),
  notifyHandoff: vi.fn(),
  notifyWorkspace: vi.fn(),
  checkWorkspaceActive: vi.fn(),
  captureError: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentChannel: {
      findFirst: mocks.agentChannelFindFirst,
      update: mocks.agentChannelUpdate,
      count: mocks.agentChannelCount,
    },
    agent: { findUnique: vi.fn().mockResolvedValue({ name: 'ایجنت تست' }) },
    conversation: {
      findFirst: mocks.conversationFindFirst,
      findUnique: mocks.conversationFindUnique,
      update: mocks.conversationUpdate,
      updateMany: mocks.conversationUpdateMany,
    },
    message: { findFirst: mocks.messageFindFirst, findUnique: vi.fn().mockResolvedValue(null) },
    contact: { findUnique: vi.fn().mockResolvedValue({ name: 'Contact' }), update: vi.fn().mockResolvedValue({}) },
    workspace: { findUnique: mocks.workspaceFindUnique },
    instagramAutomationSettings: { findUnique: vi.fn().mockResolvedValue(null) },
    inboundEvent: { update: vi.fn().mockResolvedValue({}) },
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/lib/crm/contact-identity', () => ({
  resolveInboundContact: mocks.resolveInboundContact,
}))
vi.mock('@/lib/ai/chat-engine', () => ({ generateReply: mocks.generateReply }))
vi.mock('@/lib/ai/handoff', () => ({
  customerAuthoredText: (text: string) => text,
  notifyHandoff: mocks.notifyHandoff,
  shouldHandoff: vi.fn(),
  handoffReplyText: vi.fn(() => ''),
  detectUnanswered: vi.fn(() => false),
}))
vi.mock('@/lib/notifications/create', () => ({ notifyWorkspace: mocks.notifyWorkspace }))
vi.mock('@/lib/billing/trial-quota-alert', () => ({
  processTrialQuotaAlert: vi.fn(),
}))
vi.mock('@/lib/billing/entitlements', () => ({
  checkWorkspaceActive: mocks.checkWorkspaceActive,
}))
vi.mock('@/lib/channels/fixed-replies', () => ({
  fixedReplyForWorkspace: mocks.fixedReply,
  fixedReplyFromProfile: vi.fn(() => 'متن پیش‌فرض'),
  WAITING_MESSAGE_MIN_INTERVAL_MS: 60_000,
}))
vi.mock('@/lib/crm/contact-activity', () => ({ bumpContactActivity: vi.fn() }))
vi.mock('@/lib/conversations/activity', () => ({
  recordConversationActivity: vi.fn(),
  buildTurnReceipts: vi.fn(() => []),
  metadataWithReceipts: vi.fn(() => ({})),
}))
vi.mock('@/lib/channels/registry', () => ({
  isMessengerType: () => true,
  getAdapter: () => ({
    parseUpdate: mocks.parseUpdate,
    sendText: mocks.sendText,
    getVoiceUrl: mocks.getVoiceUrl,
  }),
}))
vi.mock('@/lib/channels/config', () => ({
  readBotToken: () => 'access-token',
  normalizeMessengerSettings: () => ({ quickReplies: [] }),
}))
vi.mock('@/lib/instagram/config', () => ({
  readPageToken: () => 'access-token',
  normalizeInstagramSettings: () => ({ quickReplies: [] }),
}))
vi.mock('@/lib/instagram/automation', () => ({
  loadAutomationPolicy: mocks.loadAutomationPolicy,
  willInstagramAutomationHandle: mocks.willAutomationHandle,
  willInstagramAutomationSilentlyIgnore: mocks.willAutomationSilentlyIgnore,
  instagramCommentDmThread: mocks.commentDmThread,
  runInstagramAutomation: mocks.runAutomation,
  shouldAgentReply: mocks.shouldAgentReply,
}))
vi.mock('@/lib/channels/idempotency', () => ({
  InboundEventLeaseBusyError: class InboundEventLeaseBusyError extends Error {},
  InboundEventLeaseLostError: class InboundEventLeaseLostError extends Error {},
  inboundExternalEventId: () => 'ig:mid-1:DM',
  claimInboundEvent: mocks.claimInboundEvent,
  withInboundEventLease: async (_lease: unknown, run: (guard: { assertActive: () => Promise<void> }) => Promise<void>) =>
    run({ assertActive: async () => undefined }),
  beginInboundEventDispatch: vi.fn().mockResolvedValue(true),
  markInboundEventEffectsCommitted: mocks.markEffectsCommitted,
  markInboundEventDeliveryCompleted: vi.fn(),
  markInboundEventDeliveryUncertain: vi.fn(),
  completeInboundEvent: mocks.completeInboundEvent,
  failInboundEvent: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/channels/conversation-lock', () => ({
  withConversationTurnLock: async (
    _args: unknown,
    run: (guard: { assertActive: () => Promise<void>; lease: { id: string } }) => Promise<void>,
  ) => run({ assertActive: async () => undefined, lease: { id: 'conversation-lease' } }),
}))
vi.mock('@/lib/conversations/source', async (original) => ({
  ...await original<typeof import('@/lib/conversations/source')>(),
  inboundMessageMetadata: () => ({ source: 'instagram' }),
}))
vi.mock('@/lib/crm/marketing-consent', () => ({
  isMarketingOptOutMessage: mocks.isMarketingOptOutMessage,
  optOutConfirmation: vi.fn(),
  optOutContact: vi.fn(),
}))
vi.mock('@/lib/instagram/emoji', () => ({ isEmojiOnly: () => false }))
vi.mock('@/lib/instagram/sender-profile', () => ({ fetchInstagramSenderProfile: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/voice/stt', () => ({ transcribeAudio: mocks.transcribeAudio, downloadAudio: mocks.downloadAudio }))
vi.mock('@/lib/ai/sales-intelligence', async (original) => ({
  ...await original<typeof import('@/lib/ai/sales-intelligence')>(),
  refreshConversationSalesInsight: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/errors/capture', () => ({
  captureError: mocks.captureError,
  captureWarning: vi.fn(),
}))
vi.mock('@/lib/instagram/media', () => ({ sendProductCarousel: vi.fn() }))
vi.mock('@/lib/products/presentation', () => ({
  formatProductFallback: vi.fn(() => ''),
  parseProductDirectives: vi.fn((text: string) => ({ text, directives: [] })),
  resolveProductShowcases: vi.fn(() => []),
}))
vi.mock('@/lib/channels/typing', () => ({ startChannelTyping: vi.fn() }))

import { handleInbound } from '@/lib/channels/handler'

const automationOnlyPolicy = {
  replyPolicy: 'AUTOMATION_ONLY',
  dmReplyPolicy: 'AUTOMATION_ONLY',
  storyReplyPolicy: 'AUTOMATION_ONLY',
  commentReplyPolicy: 'AUTOMATION_ONLY',
  stopWords: [],
  aiEnabled: true,
  storyReactionReplyEnabled: false,
  storyReactionReplyText: null,
  commentEmojiReplyEnabled: false,
  commentEmojiReplyText: null,
  likeDmAfterReply: false,
  likeStoryReplyAfterReply: false,
  likeStoryReactionAfterReply: false,
  likeCommentAfterReply: false,
}

describe('Instagram AUTOMATION_ONLY inbound persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isMarketingOptOutMessage.mockReturnValue(false)
    mocks.checkWorkspaceActive.mockResolvedValue({ allowed: true, plan: 'STARTER' })
    mocks.fixedReply.mockResolvedValue('متن پیش‌فرض')
    mocks.agentChannelFindFirst.mockResolvedValue({
      id: 'channel-1',
      config: { accessToken: 'encrypted' },
      agent: {
        id: 'agent-1',
        name: 'ایجنت تست',
        workspaceId: 'workspace-1',
        systemPrompt: 'system',
        language: 'fa',
        model: null,
        temperature: 0.2,
        maxTokens: 500,
        fallbackMessage: null,
        welcomeMessage: null,
        handoffEnabled: false,
        handoffMessage: null,
        handoffKeywords: [],
        voiceInputEnabled: true,
        voiceHandoffEnabled: false,
        imageInputEnabled: false,
        active: true,
        promptConfig: null,
        roleTemplate: null,
        requireCustomerInfo: false,
        customerInfoPrompt: null,
        productAccessEnabled: false,
        orderTrackingEnabled: false,
      },
    })
    mocks.agentChannelUpdate.mockResolvedValue({})
    mocks.agentChannelCount.mockResolvedValue(1)
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM',
      platformMessageId: 'mid-1',
      senderId: 'sender-1',
      senderName: 'Sender',
      text: 'پیامی که هیچ سناریویی نمی‌گیرد',
      chatId: 'sender-1',
    }])
    mocks.claimInboundEvent.mockResolvedValue({
      status: 'claimed',
      lease: {
        id: 'event-1',
        leaseToken: 'event-lease',
        deliveryStartedAt: null,
        deliveryCompletedAt: null,
      },
    })
    mocks.loadAutomationPolicy.mockResolvedValue(automationOnlyPolicy)
    mocks.conversationFindFirst.mockResolvedValue(null)
    mocks.willAutomationHandle.mockResolvedValue(false)
    mocks.willAutomationSilentlyIgnore.mockResolvedValue(false)
    mocks.commentDmThread.mockResolvedValue(null)
    mocks.runAutomation.mockResolvedValue({ handled: false, replied: false })
    mocks.shouldAgentReply.mockResolvedValue(false)
    mocks.markEffectsCommitted.mockResolvedValue(undefined)
    mocks.completeInboundEvent.mockResolvedValue(undefined)
    mocks.conversationUpdate.mockResolvedValue({})
    mocks.conversationUpdateMany.mockResolvedValue({ count: 1 })
    mocks.conversationFindUnique.mockResolvedValue(null)
    mocks.messageFindFirst.mockResolvedValue(null)
    mocks.workspaceFindUnique.mockResolvedValue(null)
    mocks.notifyHandoff.mockResolvedValue(undefined)
    mocks.notifyWorkspace.mockResolvedValue(undefined)
    mocks.sendText.mockResolvedValue(undefined)
    mocks.resolveInboundContact.mockResolvedValue('contact-1')
    // persistInboundOnly / persistFixedAssistantReply run inside $transaction.
    mocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      typeof fn === 'function'
        ? fn({
            $queryRaw: vi.fn().mockResolvedValue([{ status: 'OPEN', handedOff: false, metadata: null }]),
            conversation: {
              // persistInboundOnly resolves get-or-create manually (upsert
              // cannot use the partial unique index as an ON CONFLICT arbiter).
              findFirst: vi.fn().mockResolvedValue({ id: 'conversation-1', status: 'OPEN', handedOff: false }),
              create: vi.fn().mockResolvedValue({ id: 'conversation-1', status: 'OPEN', handedOff: false }),
              update: vi.fn().mockResolvedValue({}),
            },
            message: {
              findFirst: vi.fn().mockResolvedValue(null),
              findUnique: vi.fn().mockResolvedValue(null),
              findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'message-1', conversationId: 'conversation-1' }),
              create: vi.fn().mockResolvedValue({ id: 'message-1' }),
              createMany: vi.fn().mockResolvedValue({ count: 1 }),
              update: vi.fn().mockResolvedValue({}),
              updateMany: vi.fn().mockResolvedValue({ count: 1 }),
              count: vi.fn().mockResolvedValue(1),
            },
            contact: { update: vi.fn().mockResolvedValue({}), findFirst: vi.fn().mockResolvedValue(null) },
            conversationSalesInsight: { upsert: vi.fn().mockResolvedValue({}) },
          })
        : Promise.resolve([]),
    )
  })

  it.each(['DM', 'COMMENT', 'STORY_REPLY', 'STORY_MENTION', 'STORY_REACTION', 'REACTION'] as const)(
    'ignores an unmatched %s without a reply, contact, conversation or handoff',
    async (kind) => {
      mocks.parseUpdate.mockReturnValue([{
        kind,
        platformMessageId: 'mid-1',
        senderId: 'sender-1',
        senderName: 'Sender',
        text: 'پیامی که هیچ سناریویی نمی‌گیرد',
        chatId: 'sender-1',
        ...(kind === 'COMMENT' ? { commentId: 'comment-1', postId: 'post-1' } : {}),
        ...(kind === 'STORY_REPLY' ? { storyId: 'story-1' } : {}),
      }])

      await handleInbound('INSTAGRAM', 'webhook-token', { object: 'instagram' })

      expect(mocks.willAutomationHandle).toHaveBeenCalledWith({
        agentId: 'agent-1',
        channelId: 'channel-1',
        msg: expect.objectContaining({ platformMessageId: 'mid-1' }),
      })
      expect(mocks.resolveInboundContact).not.toHaveBeenCalled()
      expect(mocks.transaction).not.toHaveBeenCalled()
      expect(mocks.sendText).not.toHaveBeenCalled()
      expect(mocks.fixedReply).not.toHaveBeenCalled()
      expect(mocks.conversationUpdateMany).not.toHaveBeenCalled()
      expect(mocks.conversationUpdate).not.toHaveBeenCalled()
      expect(mocks.notifyHandoff).not.toHaveBeenCalled()
      expect(mocks.notifyWorkspace).not.toHaveBeenCalled()
      expect(mocks.runAutomation).not.toHaveBeenCalled()
      expect(mocks.generateReply).not.toHaveBeenCalled()
      expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'event-1' }),
        expect.objectContaining({
          conversationId: null,
          inboundMessageId: null,
          resultMessageId: null,
          result: { outcome: 'AUTOMATION_ONLY_UNMATCHED' },
        }),
      )
      expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
    },
  )

  it('ignores unmatched messages even when the previous thread belongs to an operator', async () => {
    mocks.conversationFindFirst.mockResolvedValue({ id: 'old-thread', status: 'HANDED_OFF', handedOff: true })
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('persists an inbound message but never runs automation when access has expired', async () => {
    mocks.checkWorkspaceActive.mockResolvedValue({ allowed: false, reason: 'SUBSCRIPTION_EXPIRED' })
    mocks.willAutomationHandle.mockResolvedValue(true)

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.resolveInboundContact).toHaveBeenCalledOnce()
    expect(mocks.transaction).toHaveBeenCalled()
    expect(mocks.willAutomationHandle).not.toHaveBeenCalled()
    expect(mocks.runAutomation).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        result: { outcome: 'PLAN_BLOCKED_SUBSCRIPTION_EXPIRED' },
      }),
    )
  })

  it('silently settles a webhook routed to a channel deleted during processing', async () => {
    mocks.claimInboundEvent.mockRejectedValue(
      Object.assign(new Error('InboundEvent_channelId_fkey'), { code: 'P2003' }),
    )
    mocks.agentChannelCount.mockResolvedValue(0)

    await expect(handleInbound('INSTAGRAM', 'webhook-token', {})).resolves.toBeUndefined()

    expect(mocks.agentChannelCount).toHaveBeenCalledWith({ where: { id: 'channel-1' } })
    expect(mocks.captureError).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  it('does not let an opt-out phrase trigger an unconfigured reply or conversation', async () => {
    mocks.isMarketingOptOutMessage.mockReturnValue(true)
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.resolveInboundContact).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('settles a SILENT scenario without creating a brand-new conversation', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1', text: 'فالو کردم',
    }])
    mocks.willAutomationHandle.mockResolvedValue(true)
    mocks.willAutomationSilentlyIgnore.mockResolvedValue(true)
    mocks.conversationFindFirst.mockResolvedValue(null)

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.resolveInboundContact).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.runAutomation).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        conversationId: null,
        inboundMessageId: null,
        resultMessageId: null,
        result: { outcome: 'SILENT_AUTOMATION_IGNORED' },
      }),
    )
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('keeps a SILENT message when the sender already has a conversation', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1', text: 'فالو کردم',
    }])
    mocks.willAutomationHandle.mockResolvedValue(true)
    mocks.willAutomationSilentlyIgnore.mockResolvedValue(true)
    mocks.conversationFindFirst.mockResolvedValue({ id: 'conversation-1' })
    mocks.runAutomation.mockResolvedValue({ handled: true, replied: false })

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.resolveInboundContact).toHaveBeenCalledOnce()
    expect(mocks.transaction).toHaveBeenCalled()
    expect(mocks.runAutomation).toHaveBeenCalledOnce()
    expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ result: { outcome: 'AUTOMATION_HANDLED' } }),
    )
  })

  it('ignores unmatched media without transcription or a generic media reply', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, voiceFileId: 'voice-1',
    }])
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.transcribeAudio).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.fixedReply).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('asks for text without STT, AI or handoff when voice input is disabled', async () => {
    const channel = await mocks.agentChannelFindFirst()
    mocks.agentChannelFindFirst.mockResolvedValue({
      ...channel,
      agent: { ...channel.agent, voiceInputEnabled: false },
    })
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, mediaKind: 'audio', mediaUrl: 'https://cdn.example/voice.mp4',
    }])

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.downloadAudio).not.toHaveBeenCalled()
    expect(mocks.transcribeAudio).not.toHaveBeenCalled()
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.fixedReply).toHaveBeenCalledWith('voiceInputDisabledMessage', 'workspace-1')
    expect(mocks.sendText).toHaveBeenCalledWith('sender-1', 'متن پیش‌فرض', undefined)
    expect(mocks.conversationUpdateMany).not.toHaveBeenCalled()
    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ result: { outcome: 'VOICE_INPUT_DISABLED' } }),
    )
  })

  it('hands a voice note to the operator without any reply when the owner chose that', async () => {
    const channel = await mocks.agentChannelFindFirst()
    mocks.agentChannelFindFirst.mockResolvedValue({
      ...channel,
      agent: { ...channel.agent, voiceInputEnabled: false, voiceHandoffEnabled: true, promptConfig: { requireHandoffContact: false } },
    })
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, mediaKind: 'audio', mediaUrl: 'https://cdn.example/voice.mp4',
    }])

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.downloadAudio).not.toHaveBeenCalled()
    expect(mocks.transcribeAudio).not.toHaveBeenCalled()
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.fixedReply).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.conversationUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { handedOff: true, status: 'HANDED_OFF' },
    }))
    expect(mocks.notifyHandoff).toHaveBeenCalledOnce()
    expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ result: { outcome: 'VOICE_HANDED_OFF' } }),
    )
  })

  it.each([
    { voiceHandoffEnabled: true, waitingAck: false },
    { voiceHandoffEnabled: false, waitingAck: true },
  ])(
    'voice note in an operator-owned thread: waiting message sent = $waitingAck when silent handoff = $voiceHandoffEnabled',
    async ({ voiceHandoffEnabled, waitingAck }) => {
      const channel = await mocks.agentChannelFindFirst()
      mocks.agentChannelFindFirst.mockResolvedValue({
        ...channel,
        agent: { ...channel.agent, voiceInputEnabled: false, voiceHandoffEnabled },
      })
      mocks.loadAutomationPolicy.mockResolvedValue({
        ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
      })
      const openThread = mocks.transaction.getMockImplementation()!
      mocks.transaction.mockImplementation(async (fn: (tx: any) => Promise<unknown>) =>
        openThread(async (tx: any) => fn({
          ...tx,
          conversation: {
            ...tx.conversation,
            findFirst: vi.fn().mockResolvedValue({ id: 'conversation-1', status: 'HANDED_OFF', handedOff: true }),
          },
        })),
      )
      mocks.parseUpdate.mockReturnValue([{
        kind: 'DM', platformMessageId: 'mid-2', senderId: 'sender-1', chatId: 'sender-1',
        text: '', hasMedia: true, mediaKind: 'audio', mediaUrl: 'https://cdn.example/voice-2.mp4',
      }])

      await handleInbound('INSTAGRAM', 'webhook-token', {})

      expect(mocks.transcribeAudio).not.toHaveBeenCalled()
      expect(mocks.generateReply).not.toHaveBeenCalled()
      if (waitingAck) {
        expect(mocks.fixedReply).toHaveBeenCalledWith('waitingForOperatorMessage', 'workspace-1')
        expect(mocks.sendText).toHaveBeenCalledOnce()
      } else {
        expect(mocks.fixedReply).not.toHaveBeenCalled()
        expect(mocks.sendText).not.toHaveBeenCalled()
      }
      expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
        expect.anything(), expect.objectContaining({ result: { outcome: 'OPERATOR_OWNED' } }),
      )
    },
  )

  it.each([
    { enabled: true, created: true, alerts: 1 },
    { enabled: false, created: true, alerts: 0 },
    { enabled: true, created: false, alerts: 0 },
  ])('sends $alerts message alert(s) after handoff (enabled=$enabled, new=$created)', async ({ enabled, created, alerts }) => {
    mocks.loadAutomationPolicy.mockResolvedValue({ ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS' })
    mocks.conversationFindUnique.mockImplementation(async ({ where }) =>
      where.workspace?.operatorMessageNotifications && enabled
        ? { channel: 'INSTAGRAM', contact: { name: null, instagramUsername: 'sara' }, workspace: { language: 'fa' } }
        : null,
    )
    const transaction = mocks.transaction.getMockImplementation()!
    mocks.transaction.mockImplementation(async (fn: (tx: any) => Promise<unknown>) =>
      transaction(async (tx: any) => fn({
        ...tx,
        conversation: {
          ...tx.conversation,
          findFirst: vi.fn().mockResolvedValue({ id: 'conversation-1', status: 'HANDED_OFF', handedOff: true }),
        },
        message: {
          ...tx.message,
          createMany: vi.fn().mockResolvedValue({ count: Number(created) }),
        },
      })),
    )
    mocks.messageFindFirst.mockResolvedValue({ id: 'operator-reply' })

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(alerts)
    if (alerts) {
      expect(mocks.notifyWorkspace).toHaveBeenCalledWith(expect.objectContaining({
        workspaceId: 'workspace-1',
        type: 'NEW_MESSAGE',
        title: '@sara',
        body: 'پیام جدید در اینستاگرام',
        link: '/conversations/conversation-1',
      }))
    }
  })

  it('keeps answering text normally while voice notes are routed to the operator', async () => {
    const channel = await mocks.agentChannelFindFirst()
    mocks.agentChannelFindFirst.mockResolvedValue({
      ...channel,
      agent: { ...channel.agent, voiceInputEnabled: false, voiceHandoffEnabled: true },
    })
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
    })

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    expect(mocks.conversationUpdateMany).not.toHaveBeenCalled()
    expect(mocks.shouldAgentReply).toHaveBeenCalled()
  })

  it.each(['TELEGRAM', 'BALE'] as const)(
    'uses the fixed no-cost response for disabled %s voice input',
    async (channel) => {
      const resolvedChannel = await mocks.agentChannelFindFirst()
      mocks.agentChannelFindFirst.mockResolvedValue({
        ...resolvedChannel,
        agent: { ...resolvedChannel.agent, voiceInputEnabled: false },
      })
      mocks.parseUpdate.mockReturnValue([{
        platformMessageId: 'message-1', senderId: 'sender-1', chatId: 'sender-1',
        text: '', hasMedia: true, mediaKind: 'voice', voiceFileId: 'voice-file-1',
      }])

      await handleInbound(channel, 'webhook-token', {})

      expect(mocks.getVoiceUrl).not.toHaveBeenCalled()
      expect(mocks.downloadAudio).not.toHaveBeenCalled()
      expect(mocks.transcribeAudio).not.toHaveBeenCalled()
      expect(mocks.generateReply).not.toHaveBeenCalled()
      expect(mocks.fixedReply).toHaveBeenCalledWith('voiceInputDisabledMessage', 'workspace-1')
      expect(mocks.sendText).toHaveBeenCalledWith('sender-1', 'متن پیش‌فرض', undefined)
      expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    },
  )

  it('transcribes an Instagram audio URL when the regular agent owns the DM', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, mediaKind: 'audio', mediaUrl: 'https://cdn.example/voice.mp4',
    }])
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
    })
    mocks.downloadAudio.mockResolvedValue({ audio: Buffer.from('audio'), mime: 'audio/mp4' })
    mocks.transcribeAudio.mockResolvedValue('قیمت این محصول چقدر است؟')

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.downloadAudio).toHaveBeenCalledWith('https://cdn.example/voice.mp4')
    expect(mocks.transcribeAudio).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: 'workspace-1',
      agentId: 'agent-1',
      idempotencyKey: 'stt:inbound:event-1',
      mime: 'audio/mp4',
    }))
    expect(mocks.transcribeAudio.mock.calls[0][0]).not.toHaveProperty('language')
    expect(mocks.shouldAgentReply).toHaveBeenCalledWith(expect.objectContaining({
      text: 'قیمت این محصول چقدر است؟',
    }))
    expect(mocks.fixedReply).not.toHaveBeenCalled()
    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
  })

  it('hints Persian from prior customer text when transcribing a later voice note', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, mediaKind: 'audio', mediaUrl: 'https://cdn.example/voice.mp4',
    }])
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
    })
    mocks.conversationFindFirst.mockResolvedValue({
      id: 'conversation-1',
      messages: [{ content: 'سلام، قیمت این محصول چنده؟', metadata: { vigentoInbound: { kind: 'DM' } } }],
    })
    mocks.downloadAudio.mockResolvedValue({ audio: Buffer.from('audio'), mime: 'audio/mp4' })
    mocks.transcribeAudio.mockResolvedValue('موجوده؟')

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.transcribeAudio).toHaveBeenCalledWith(expect.objectContaining({ language: 'fa' }))
  })

  it.each(['DM', 'COMMENT', 'STORY_REPLY'] as const)('still executes a configured %s scenario without the default agent', async (kind) => {
    mocks.parseUpdate.mockReturnValue([{
      kind, platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1', text: 'سویشرت',
    }])
    mocks.willAutomationHandle.mockResolvedValue(true)
    mocks.runAutomation.mockResolvedValue({ handled: true, replied: false })
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.runAutomation).toHaveBeenCalledOnce()
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.fixedReply).not.toHaveBeenCalled()
    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
      expect.anything(), expect.objectContaining({ result: { outcome: 'AUTOMATION_HANDLED' } }),
    )
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('honors an explicitly configured story reaction reply', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'STORY_REACTION', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1', text: '❤️',
    }])
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, storyReactionReplyEnabled: true, storyReactionReplyText: 'ممنون از شما',
    })
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.sendText).toHaveBeenCalledWith('sender-1', 'ممنون از شما', expect.anything())
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('uses the event-specific policy instead of the global automation-only default', async () => {
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
    })
    mocks.runAutomation.mockResolvedValue({ handled: false, replied: false })
    mocks.shouldAgentReply.mockResolvedValue(false)
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.willAutomationHandle).not.toHaveBeenCalled()
    expect(mocks.resolveInboundContact).toHaveBeenCalledOnce()
    expect(mocks.transaction).toHaveBeenCalled()
    expect(mocks.shouldAgentReply).toHaveBeenCalledOnce()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  describe('comment answered in Direct', () => {
    const comment = {
      kind: 'COMMENT', platformMessageId: 'comment-1', senderId: 'ig-user-1', senderName: 'user',
      text: 'الو', chatId: 'comment:comment-1', commentId: 'comment-1', postId: 'post-1',
    }
    let threadLookups: unknown[]

    beforeEach(() => {
      threadLookups = []
      mocks.parseUpdate.mockReturnValue([comment])
      mocks.willAutomationHandle.mockResolvedValue(true)
      mocks.runAutomation.mockResolvedValue({ handled: true, replied: true })
      const original = mocks.transaction.getMockImplementation()!
      mocks.transaction.mockImplementation(async (fn: unknown) => original(
        typeof fn === 'function'
          ? (tx: { conversation: { findFirst: (args: unknown) => Promise<unknown> } }) => {
              const findFirst = tx.conversation.findFirst
              tx.conversation.findFirst = (args: unknown) => {
                threadLookups.push(args)
                return findFirst(args)
              }
              return fn(tx)
            }
          : fn,
      ))
    })

    it('files the comment under the commenter\'s DM thread', async () => {
      mocks.commentDmThread.mockResolvedValue('ig-user-1')
      await handleInbound('INSTAGRAM', 'webhook-token', {})
      expect(mocks.commentDmThread).toHaveBeenCalledWith(expect.objectContaining({
        agentId: 'agent-1', channelId: 'channel-1',
      }))
      expect(threadLookups[0]).toMatchObject({ where: { externalId: 'ig-user-1' } })
      expect(mocks.runAutomation).toHaveBeenCalledWith(expect.objectContaining({
        conversationId: 'conversation-1',
      }))
      expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
    })

    it('keeps the comment thread when an operator owns the DM thread', async () => {
      mocks.commentDmThread.mockResolvedValue('ig-user-1')
      mocks.conversationFindFirst.mockResolvedValue({ handedOff: true, status: 'HANDED_OFF' })
      await handleInbound('INSTAGRAM', 'webhook-token', {})
      expect(threadLookups[0]).toMatchObject({ where: { externalId: 'comment:comment-1' } })
    })

    it('keeps the comment thread when no Direct scenario answers it', async () => {
      await handleInbound('INSTAGRAM', 'webhook-token', {})
      expect(threadLookups[0]).toMatchObject({ where: { externalId: 'comment:comment-1' } })
    })
  })

  it('runs a matching media scenario without inserting a generic media reply', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true,
    }])
    mocks.willAutomationHandle.mockResolvedValue(true)
    mocks.runAutomation.mockResolvedValue({ handled: true, replied: false })
    await handleInbound('INSTAGRAM', 'webhook-token', {})
    expect(mocks.runAutomation).toHaveBeenCalledOnce()
    expect(mocks.fixedReply).not.toHaveBeenCalled()
    expect(mocks.sendText).not.toHaveBeenCalled()
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('hands unsupported media to an operator when the regular agent owns the DM', async () => {
    const channel = await mocks.agentChannelFindFirst()
    mocks.agentChannelFindFirst.mockResolvedValue({ ...channel, agent: { ...channel.agent, promptConfig: { requireHandoffContact: false } } })
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, mediaKind: 'image',
    }])
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
    })

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.fixedReply).toHaveBeenCalledWith('mediaUnsupportedMessage', 'workspace-1')
    expect(mocks.notifyHandoff).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: 'workspace-1',
      conversationId: 'conversation-1',
      agentId: 'agent-1',
      reason: expect.stringContaining('image'),
    }))
    expect(mocks.sendText).toHaveBeenCalledWith('sender-1', expect.stringContaining('نام و شمارهٔ تماس'), undefined)
    expect(mocks.generateReply).not.toHaveBeenCalled()
    expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
  })

  it('by default asks for contact details before alerting about unsupported media', async () => {
    mocks.parseUpdate.mockReturnValue([{
      kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
      text: '', hasMedia: true, mediaKind: 'image',
    }])
    mocks.loadAutomationPolicy.mockResolvedValue({
      ...automationOnlyPolicy, dmReplyPolicy: 'AGENT_EXCEPT_SCENARIOS',
    })

    await handleInbound('INSTAGRAM', 'webhook-token', {})

    expect(mocks.sendText).toHaveBeenCalledWith('sender-1', expect.stringContaining('نام و شمارهٔ تماس'), undefined)
    expect(mocks.notifyHandoff).not.toHaveBeenCalled()
    expect(mocks.generateReply).not.toHaveBeenCalled()
  })
  describe('agent switched off', () => {
    const allAgentPolicy = {
      ...automationOnlyPolicy,
      replyPolicy: 'ALL_AGENT',
      dmReplyPolicy: 'ALL_AGENT',
      storyReplyPolicy: 'ALL_AGENT',
      commentReplyPolicy: 'ALL_AGENT',
    }

    beforeEach(async () => {
      const channel = await mocks.agentChannelFindFirst()
      mocks.agentChannelFindFirst.mockResolvedValue({ ...channel, agent: { ...channel.agent, active: false } })
      mocks.loadAutomationPolicy.mockResolvedValue(allAgentPolicy)
      mocks.shouldAgentReply.mockResolvedValue(true)
    })

    it('still runs a matching Instagram scenario, without the AI', async () => {
      mocks.willAutomationHandle.mockResolvedValue(true)
      mocks.runAutomation.mockResolvedValue({ handled: true, replied: true })

      await handleInbound('INSTAGRAM', 'webhook-token', {})

      expect(mocks.runAutomation).toHaveBeenCalledOnce()
      expect(mocks.generateReply).not.toHaveBeenCalled()
      expect(mocks.completeInboundEvent).toHaveBeenCalledOnce()
    })

    it('treats an unmatched message as scenarios-only: no AI, no conversation', async () => {
      await handleInbound('INSTAGRAM', 'webhook-token', {})

      expect(mocks.willAutomationHandle).toHaveBeenCalledOnce()
      expect(mocks.transaction).not.toHaveBeenCalled()
      expect(mocks.sendText).not.toHaveBeenCalled()
      expect(mocks.generateReply).not.toHaveBeenCalled()
      expect(mocks.markEffectsCommitted).toHaveBeenCalledWith(
        expect.anything(), expect.objectContaining({ result: { outcome: 'AUTOMATION_ONLY_UNMATCHED' } }),
      )
    })

    it('sends no voice fallback for a voice note', async () => {
      const channel = await mocks.agentChannelFindFirst()
      mocks.agentChannelFindFirst.mockResolvedValue({ ...channel, agent: { ...channel.agent, voiceInputEnabled: false, voiceHandoffEnabled: true } })
      mocks.parseUpdate.mockReturnValue([{
        kind: 'DM', platformMessageId: 'mid-1', senderId: 'sender-1', chatId: 'sender-1',
        text: '', hasMedia: true, mediaKind: 'audio', mediaUrl: 'https://cdn.example/voice.mp4',
      }])

      await handleInbound('INSTAGRAM', 'webhook-token', {})

      expect(mocks.transcribeAudio).not.toHaveBeenCalled()
      expect(mocks.fixedReply).not.toHaveBeenCalled()
      expect(mocks.notifyHandoff).not.toHaveBeenCalled()
      expect(mocks.sendText).not.toHaveBeenCalled()
      expect(mocks.generateReply).not.toHaveBeenCalled()
    })
  })
})
