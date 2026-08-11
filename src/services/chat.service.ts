import { supabaseAdmin } from '../config/supabase.js';

export interface ChatSession {
  id?: string;
  user_id: string;
  title: string;
  document_ids?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface ChatMessage {
  id?: string;
  session_id: string;
  user_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  sources?: any;
  created_at?: string;
}

export class ChatService {
  /**
   * Get all sessions for a user.
   */
  public async getUserSessions(userId: string): Promise<ChatSession[]> {
    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error) throw new Error(error.message);
    return data || [];
  }

  /**
   * Create a new chat session.
   */
  public async createSession(userId: string, title = 'New Chat', documentIds: string[] = []): Promise<ChatSession> {
    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .insert({
        user_id: userId,
        title,
        document_ids: documentIds,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  /**
   * Get session details by ID.
   */
  public async getSessionById(sessionId: string, userId: string): Promise<ChatSession | null> {
    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .single();

    if (error) return null;
    return data;
  }

  /**
   * Update session title.
   */
  public async updateSession(sessionId: string, userId: string, title: string): Promise<ChatSession> {
    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .update({ title, updated_at: new Date().toISOString() })
      .eq('id', sessionId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  /**
   * Delete a session and its messages.
   */
  public async deleteSession(sessionId: string, userId: string): Promise<boolean> {
    // Delete messages first
    await supabaseAdmin.from('chat_messages').delete().eq('session_id', sessionId).eq('user_id', userId);
    // Delete session
    const { error } = await supabaseAdmin.from('chat_sessions').delete().eq('id', sessionId).eq('user_id', userId);
    if (error) throw new Error(error.message);
    return true;
  }

  /**
   * Add documents to session.
   */
  public async addDocumentsToSession(sessionId: string, userId: string, documentIds: string[]): Promise<ChatSession> {
    const session = await this.getSessionById(sessionId, userId);
    if (!session) throw new Error('Session not found');

    const currentDocIds = new Set(session.document_ids || []);
    documentIds.forEach((id) => currentDocIds.add(id));

    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .update({
        document_ids: Array.from(currentDocIds),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  /**
   * Remove a document from a session.
   */
  public async removeDocumentFromSession(sessionId: string, userId: string, documentId: string): Promise<ChatSession> {
    const session = await this.getSessionById(sessionId, userId);
    if (!session) throw new Error('Session not found');

    const updatedDocIds = (session.document_ids || []).filter((id) => id !== documentId);

    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .update({
        document_ids: updatedDocIds,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  /**
   * Get all messages in a session.
   */
  public async getSessionMessages(sessionId: string, userId: string): Promise<ChatMessage[]> {
    const session = await this.getSessionById(sessionId, userId);
    if (!session) throw new Error('Session not found or access denied');

    const { data, error } = await supabaseAdmin
      .from('chat_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);
    return data || [];
  }

  /**
   * Clear all messages in a session.
   */
  public async clearSessionMessages(sessionId: string, userId: string): Promise<boolean> {
    const { error } = await supabaseAdmin
      .from('chat_messages')
      .delete()
      .eq('session_id', sessionId)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
    return true;
  }

  /**
   * Save a message into a session.
   */
  public async saveMessage(
    sessionId: string,
    userId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
    sources?: any
  ): Promise<ChatMessage> {
    const { data, error } = await supabaseAdmin
      .from('chat_messages')
      .insert({
        session_id: sessionId,
        user_id: userId,
        role,
        content,
        sources: sources || null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    await supabaseAdmin
      .from('chat_sessions')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', sessionId);

    return data;
  }
}

export const chatService = new ChatService();
