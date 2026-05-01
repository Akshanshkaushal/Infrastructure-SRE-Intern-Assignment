import { MongoClient } from 'mongodb';
import { config } from '../config.js';

let mongoClient;
let database;

export async function connectMongo() {
  if (database) {
    return database;
  }

  mongoClient = new MongoClient(config.mongo.url, {
    maxPoolSize: 100,
    minPoolSize: 5,
    retryReads: true,
    retryWrites: true
  });

  await mongoClient.connect();
  database = mongoClient.db(config.mongo.database);

  await database.collection('raw_signals').createIndexes([
    { key: { signal_id: 1 }, unique: true },
    { key: { component_id: 1, received_at: -1 } },
    { key: { work_item_id: 1, received_at: -1 } },
    { key: { severity: 1, received_at: -1 } }
  ]);

  return database;
}

export async function rawSignalsCollection() {
  const db = await connectMongo();
  return db.collection('raw_signals');
}

export async function mongoHealth() {
  const db = await connectMongo();
  await db.command({ ping: 1 });
  return { status: 'ok' };
}

export async function closeMongo() {
  if (mongoClient) {
    await mongoClient.close();
  }
}
