import {
  SendMessageCommand,
  ReceiveMessageCommand,
  DeleteMessageCommand,
  GetQueueAttributesCommand,
  PurgeQueueCommand,
  SendMessageBatchCommand,
  DeleteMessageBatchCommand,
} from '@aws-sdk/client-sqs';
import { sqsClient, AWS_QUEUES, getSQSQueueUrl } from '../utils/aws-client';

export interface SQSMessage<T = any> {
  id: string;
  body: T;
  receiptHandle: string;
  attributes?: Record<string, string>;
}

export class SQSService {
  private queueUrl: string;
  private queueName: keyof typeof AWS_QUEUES;

  constructor(queueName: keyof typeof AWS_QUEUES) {
    this.queueName = queueName;
    this.queueUrl = getSQSQueueUrl(AWS_QUEUES[queueName]);
  }

  /**
   * Send a message to the queue
   */
  async sendMessage<T>(
    message: T,
    options?: {
      delaySeconds?: number;
      messageGroupId?: string; // For FIFO queues
      messageDeduplicationId?: string; // For FIFO queues
      attributes?: Record<string, string>;
    }
  ): Promise<string> {
    const command = new SendMessageCommand({
      QueueUrl: this.queueUrl,
      MessageBody: JSON.stringify(message),
      DelaySeconds: options?.delaySeconds,
      MessageGroupId: options?.messageGroupId,
      MessageDeduplicationId: options?.messageDeduplicationId,
      MessageAttributes: this.formatMessageAttributes(options?.attributes),
    });

    try {
      const response = await sqsClient.send(command);
      console.log(`Message sent to ${this.queueName}:`, response.MessageId);
      return response.MessageId!;
    } catch (error) {
      console.error(`Failed to send message to ${this.queueName}:`, error);
      throw error;
    }
  }

  /**
   * Send multiple messages in batch
   */
  async sendMessageBatch<T>(
    messages: Array<{
      id: string;
      body: T;
      delaySeconds?: number;
      attributes?: Record<string, string>;
    }>
  ): Promise<void> {
    if (messages.length === 0) return;
    
    // SQS batch limit is 10 messages
    const batches = [];
    for (let i = 0; i < messages.length; i += 10) {
      batches.push(messages.slice(i, i + 10));
    }

    for (const batch of batches) {
      const command = new SendMessageBatchCommand({
        QueueUrl: this.queueUrl,
        Entries: batch.map(msg => ({
          Id: msg.id,
          MessageBody: JSON.stringify(msg.body),
          DelaySeconds: msg.delaySeconds,
          MessageAttributes: this.formatMessageAttributes(msg.attributes),
        })),
      });

      try {
        const response = await sqsClient.send(command);
        
        if (response.Failed && response.Failed.length > 0) {
          console.error(`Failed to send some messages to ${this.queueName}:`, response.Failed);
        }
        
        console.log(`Batch sent to ${this.queueName}: ${response.Successful?.length} messages`);
      } catch (error) {
        console.error(`Failed to send batch to ${this.queueName}:`, error);
        throw error;
      }
    }
  }

  /**
   * Receive messages from the queue
   */
  async receiveMessages<T>(
    options?: {
      maxMessages?: number; // 1-10
      waitTimeSeconds?: number; // Long polling
      visibilityTimeout?: number;
    }
  ): Promise<SQSMessage<T>[]> {
    const command = new ReceiveMessageCommand({
      QueueUrl: this.queueUrl,
      MaxNumberOfMessages: options?.maxMessages || 1,
      WaitTimeSeconds: options?.waitTimeSeconds || 0,
      VisibilityTimeout: options?.visibilityTimeout,
      MessageAttributeNames: ['All'],
      AttributeNames: ['All'],
    });

    try {
      const response = await sqsClient.send(command);
      
      if (!response.Messages || response.Messages.length === 0) {
        return [];
      }

      return response.Messages.map(msg => ({
        id: msg.MessageId!,
        body: JSON.parse(msg.Body!) as T,
        receiptHandle: msg.ReceiptHandle!,
        attributes: this.parseMessageAttributes(msg.MessageAttributes),
      }));
    } catch (error) {
      console.error(`Failed to receive messages from ${this.queueName}:`, error);
      throw error;
    }
  }

  /**
   * Delete a message from the queue
   */
  async deleteMessage(receiptHandle: string): Promise<void> {
    const command = new DeleteMessageCommand({
      QueueUrl: this.queueUrl,
      ReceiptHandle: receiptHandle,
    });

    try {
      await sqsClient.send(command);
      console.log(`Message deleted from ${this.queueName}`);
    } catch (error) {
      console.error(`Failed to delete message from ${this.queueName}:`, error);
      throw error;
    }
  }

  /**
   * Delete multiple messages in batch
   */
  async deleteMessageBatch(receiptHandles: string[]): Promise<void> {
    if (receiptHandles.length === 0) return;

    // SQS batch limit is 10 messages
    const batches = [];
    for (let i = 0; i < receiptHandles.length; i += 10) {
      batches.push(receiptHandles.slice(i, i + 10));
    }

    for (const batch of batches) {
      const command = new DeleteMessageBatchCommand({
        QueueUrl: this.queueUrl,
        Entries: batch.map((handle, index) => ({
          Id: String(index),
          ReceiptHandle: handle,
        })),
      });

      try {
        const response = await sqsClient.send(command);
        
        if (response.Failed && response.Failed.length > 0) {
          console.error(`Failed to delete some messages from ${this.queueName}:`, response.Failed);
        }
        
        console.log(`Batch deleted from ${this.queueName}: ${response.Successful?.length} messages`);
      } catch (error) {
        console.error(`Failed to delete batch from ${this.queueName}:`, error);
        throw error;
      }
    }
  }

  /**
   * Get queue attributes (message count, etc.)
   */
  async getQueueAttributes(): Promise<{
    approximateMessages: number;
    approximateMessagesNotVisible: number;
    approximateMessagesDelayed: number;
  }> {
    const command = new GetQueueAttributesCommand({
      QueueUrl: this.queueUrl,
      AttributeNames: [
        'ApproximateNumberOfMessages',
        'ApproximateNumberOfMessagesNotVisible',
        'ApproximateNumberOfMessagesDelayed',
      ],
    });

    try {
      const response = await sqsClient.send(command);
      
      return {
        approximateMessages: parseInt(response.Attributes?.ApproximateNumberOfMessages || '0'),
        approximateMessagesNotVisible: parseInt(response.Attributes?.ApproximateNumberOfMessagesNotVisible || '0'),
        approximateMessagesDelayed: parseInt(response.Attributes?.ApproximateNumberOfMessagesDelayed || '0'),
      };
    } catch (error) {
      console.error(`Failed to get attributes for ${this.queueName}:`, error);
      throw error;
    }
  }

  /**
   * Purge all messages from the queue (use with caution!)
   */
  async purgeQueue(): Promise<void> {
    const command = new PurgeQueueCommand({
      QueueUrl: this.queueUrl,
    });

    try {
      await sqsClient.send(command);
      console.warn(`Queue ${this.queueName} has been purged!`);
    } catch (error) {
      console.error(`Failed to purge ${this.queueName}:`, error);
      throw error;
    }
  }

  /**
   * Process messages with a handler function
   */
  async processMessages<T>(
    handler: (message: SQSMessage<T>) => Promise<void>,
    options?: {
      maxMessages?: number;
      waitTimeSeconds?: number;
      visibilityTimeout?: number;
      stopOnError?: boolean;
    }
  ): Promise<number> {
    const messages = await this.receiveMessages<T>(options);
    let processedCount = 0;

    for (const message of messages) {
      try {
        await handler(message);
        await this.deleteMessage(message.receiptHandle);
        processedCount++;
      } catch (error) {
        console.error(`Error processing message ${message.id}:`, error);
        
        if (options?.stopOnError) {
          throw error;
        }
      }
    }

    return processedCount;
  }

  /**
   * Format message attributes for sending
   */
  private formatMessageAttributes(
    attributes?: Record<string, string>
  ): Record<string, any> | undefined {
    if (!attributes) return undefined;

    const formatted: Record<string, any> = {};
    
    for (const [key, value] of Object.entries(attributes)) {
      formatted[key] = {
        DataType: 'String',
        StringValue: value,
      };
    }

    return formatted;
  }

  /**
   * Parse message attributes from received message
   */
  private parseMessageAttributes(
    attributes?: Record<string, any>
  ): Record<string, string> {
    if (!attributes) return {};

    const parsed: Record<string, string> = {};
    
    for (const [key, value] of Object.entries(attributes)) {
      if (value.StringValue) {
        parsed[key] = value.StringValue;
      }
    }

    return parsed;
  }
}

// Export service instances for common queues
export const scraperQueue = new SQSService('SCRAPER');
export const notificationQueue = new SQSService('NOTIFICATION');
export const analyticsQueue = new SQSService('ANALYTICS');

export default SQSService;