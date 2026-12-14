import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Conversation } from '../types';
import { loadConversations, deleteConversation } from '../storage';

interface ConversationsModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (conversation: Conversation) => void;
}

export default function ConversationsModal({
  visible,
  onClose,
  onSelect,
}: ConversationsModalProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      loadConversationsList();
    }
  }, [visible]);

  async function loadConversationsList() {
    setLoading(true);
    try {
      const data = await loadConversations();
      // Sort by most recently updated
      setConversations(data.sort((a, b) => b.updatedAt - a.updatedAt));
    } catch (error) {
      Alert.alert('Error', 'Failed to load conversations');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string, name: string) {
    Alert.alert('Delete Conversation?', `Are you sure you want to delete "${name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteConversation(id);
            setConversations((prev) => prev.filter((c) => c.id !== id));
          } catch (error) {
            Alert.alert('Error', 'Failed to delete conversation');
          }
        },
      },
    ]);
  }

  async function handleExport(conversation: Conversation) {
    const transcript = conversation.messages
      .map((message) => `### ${message.role === 'user' ? 'User' : 'Claude'}\n\n${message.content}`)
      .join('\n\n');
    const systemPrompt = conversation.system
      ? `\n\n## System prompt\n\n${conversation.system}`
      : '';
    const content = [
      `# ${conversation.name}`,
      '',
      `- Model: ${conversation.model}`,
      `- Max tokens: ${conversation.maxTokens}`,
      `- Temperature: ${conversation.temperature}`,
      systemPrompt,
      '',
      '## Conversation',
      '',
      transcript,
    ].join('\n');

    try {
      const fileName = `${conversation.name
        .trim()
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
        .replace(/\s+/g, ' ')}.md`;

      if (Platform.OS === 'android') {
        const permission =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permission.granted) {
          return;
        }

        const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permission.directoryUri,
          fileName,
          'text/markdown'
        );
        await FileSystem.writeAsStringAsync(fileUri, content, { encoding: 'utf8' });
        Alert.alert('Export complete', `Saved "${fileName}".`);
        return;
      }

      const file = new File(Paths.cache, fileName);
      file.create({ overwrite: true });
      file.write(content);
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('File sharing is not available on this device.');
      }
      await Sharing.shareAsync(file.uri, {
        UTI: 'net.daringfireball.markdown',
        mimeType: 'text/markdown',
        dialogTitle: `Export ${conversation.name}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save this conversation.';
      Alert.alert('Export failed', message);
    }
  }

  function formatDate(timestamp: number): string {
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Saved Conversations</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.closeButton}>✕</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#0891b2" />
          </View>
        ) : conversations.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyText}>No saved conversations yet</Text>
          </View>
        ) : (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {conversations.map((conversation) => (
              <View
                key={conversation.id}
                style={styles.conversationItem}
              >
                <Pressable
                  style={styles.conversationInfo}
                  onPress={() => {
                    onSelect(conversation);
                    onClose();
                  }}
                >
                  <Text style={styles.conversationName}>{conversation.name}</Text>
                  <Text style={styles.conversationMeta}>
                    {conversation.model} · {conversation.messages.length}{' '}
                    {conversation.messages.length === 1 ? 'message' : 'messages'} ·{' '}
                    {formatDate(conversation.updatedAt)}
                  </Text>
                </Pressable>
                <View style={styles.actions}>
                  <Pressable
                    style={styles.exportButton}
                    onPress={() => handleExport(conversation)}
                    accessibilityRole="button"
                    accessibilityLabel={`Export ${conversation.name}`}
                  >
                    <Text style={styles.exportButtonText}>Export</Text>
                  </Pressable>
                  <Pressable
                    style={styles.deleteButton}
                    onPress={() => handleDelete(conversation.id, conversation.name)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${conversation.name}`}
                  >
                    <Text style={styles.deleteButtonText}>🗑</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#faf5f0',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e8ddd5',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1f2937',
  },
  closeButton: {
    fontSize: 24,
    color: '#6b7280',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#9a9488',
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 12,
  },
  conversationItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e8ddd5',
  },
  conversationInfo: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  conversationName: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1f2937',
    marginBottom: 4,
  },
  conversationMeta: {
    fontSize: 12,
    color: '#9a9488',
  },
  deleteButton: {
    padding: 8,
  },
  exportButton: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  exportButtonText: {
    color: '#0891b2',
    fontSize: 13,
    fontWeight: '600',
  },
  deleteButtonText: {
    fontSize: 18,
  },
});
