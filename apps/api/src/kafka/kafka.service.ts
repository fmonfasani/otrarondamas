import { Injectable, Inject } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';

@Injectable()
export class KafkaService {
  constructor(@Inject('KAFKA_SERVICE') private kafkaClient: ClientKafka) {}

  async publishOrderCreated(orderData: any) {
    await this.kafkaClient.emit('orders.created', JSON.stringify(orderData));
  }

  async publishOrderUpdated(orderId: string, changes: any) {
    await this.kafkaClient.emit(
      'orders.updated',
      JSON.stringify({ orderId, changes, timestamp: new Date() }),
    );
  }

  async publishInventoryUpdated(productId: string, stock: number, businessId: string) {
    await this.kafkaClient.emit(
      'inventory.updated',
      JSON.stringify({ productId, stock, businessId, timestamp: new Date() }),
    );
  }

  async publishNotification(userId: string, businessId: string, message: string) {
    await this.kafkaClient.emit(
      'notifications.sent',
      JSON.stringify({ userId, businessId, message, timestamp: new Date() }),
    );
  }
}
