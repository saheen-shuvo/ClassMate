
const { MongoClient } = require("mongodb");

let client;
let db;
let connectionPromise;

const connectDB = async () => {
  if (connectionPromise) return connectionPromise;

  const { MONGODB_URI, DB_NAME } = process.env;
  if (!MONGODB_URI || !DB_NAME) {
    throw new Error("MONGODB_URI and DB_NAME must be configured.");
  }

  const connectingClient = new MongoClient(MONGODB_URI);
  client = connectingClient;

  connectionPromise = connectingClient.connect()
    .then(() => {
      db = connectingClient.db(DB_NAME);
      console.log("MongoDB connected successfully!");
      return db;
    })
    .catch((error) => {
      if (client === connectingClient) {
        client = undefined;
        db = undefined;
        connectionPromise = undefined;
      }
      return connectingClient.close()
        .catch((closeError) => {
          console.error("MongoDB client cleanup failed:", closeError.message);
        })
        .then(() => {
          console.error("MongoDB connection failed:", error.message);
          throw error;
        });
    });

  return connectionPromise;
};

const getDB = () => {
  if (!db) {
    throw new Error("Database is not connected yet.");
  }

  return db;
};

const getClient = () => client;

module.exports = { connectDB, getClient, getDB };
