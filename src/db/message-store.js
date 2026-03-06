function upsertAuthor(statement, author) {
  statement.run({
    ...author,
    bot: author.bot ? 1 : 0
  });
}

function resolveReplyTargetId(messageRecord, batchMessageIds, hasMessageStatement) {
  if (!messageRecord.replyToMessageId) {
    return null;
  }

  if (batchMessageIds.has(messageRecord.replyToMessageId)) {
    return messageRecord.replyToMessageId;
  }

  const existing = hasMessageStatement.get(messageRecord.replyToMessageId);
  return existing ? messageRecord.replyToMessageId : null;
}

export function persistSerializedMessages(db, rows) {
  if (rows.length === 0) {
    return 0;
  }

  const batchMessageIds = new Set(rows.map((row) => row.message.id));

  const insert = db.transaction(() => {
    const upsertAuthorStatement = db.prepare(`
      INSERT INTO authors (id, username, global_name, bot)
      VALUES (@id, @username, @globalName, @bot)
      ON CONFLICT(id) DO UPDATE SET
        username = excluded.username,
        global_name = excluded.global_name,
        bot = excluded.bot
    `);

    const upsertMessageStatement = db.prepare(`
      INSERT INTO messages (
        id,
        channel_id,
        thread_id,
        author_id,
        timestamp,
        edited_timestamp,
        content_raw,
        content_normalized,
        reply_to_message_id,
        is_pinned,
        reaction_count,
        attachment_count,
        link_count,
        has_embed
      )
      VALUES (
        @id,
        @channelId,
        @threadId,
        @authorId,
        @timestamp,
        @editedTimestamp,
        @contentRaw,
        @contentNormalized,
        @replyToMessageId,
        @isPinned,
        @reactionCount,
        @attachmentCount,
        @linkCount,
        @hasEmbed
      )
      ON CONFLICT(id) DO UPDATE SET
        channel_id = excluded.channel_id,
        thread_id = excluded.thread_id,
        author_id = excluded.author_id,
        timestamp = excluded.timestamp,
        edited_timestamp = excluded.edited_timestamp,
        content_raw = excluded.content_raw,
        content_normalized = excluded.content_normalized,
        reply_to_message_id = excluded.reply_to_message_id,
        is_pinned = excluded.is_pinned,
        reaction_count = excluded.reaction_count,
        attachment_count = excluded.attachment_count,
        link_count = excluded.link_count,
        has_embed = excluded.has_embed
    `);

    const deleteLinksStatement = db.prepare("DELETE FROM message_links WHERE message_id = ?");
    const insertLinkStatement = db.prepare(`
      INSERT INTO message_links (message_id, url, domain)
      VALUES (@messageId, @url, @domain)
      ON CONFLICT(message_id, url) DO UPDATE SET
        domain = excluded.domain
    `);

    const deleteAttachmentsStatement = db.prepare("DELETE FROM message_attachments WHERE message_id = ?");
    const insertAttachmentStatement = db.prepare(`
      INSERT INTO message_attachments (
        message_id,
        attachment_id,
        filename,
        content_type,
        url
      )
      VALUES (
        @messageId,
        @attachmentId,
        @filename,
        @contentType,
        @url
      )
      ON CONFLICT(message_id, attachment_id) DO UPDATE SET
        filename = excluded.filename,
        content_type = excluded.content_type,
        url = excluded.url
    `);

    const hasMessageStatement = db.prepare("SELECT 1 FROM messages WHERE id = ?");

    for (const row of rows) {
      upsertAuthor(upsertAuthorStatement, row.author);

      upsertMessageStatement.run({
        ...row.message,
        replyToMessageId: resolveReplyTargetId(row.message, batchMessageIds, hasMessageStatement),
        isPinned: row.message.isPinned ? 1 : 0,
        hasEmbed: row.message.hasEmbed ? 1 : 0
      });

      deleteLinksStatement.run(row.message.id);
      for (const link of row.links) {
        insertLinkStatement.run(link);
      }

      deleteAttachmentsStatement.run(row.message.id);
      for (const attachment of row.attachments) {
        insertAttachmentStatement.run(attachment);
      }
    }
  });

  insert();
  return rows.length;
}
