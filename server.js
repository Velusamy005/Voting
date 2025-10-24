const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const CryptoJS = require('crypto-js');

const app = express();
app.use(express.json());
app.use(cors());

// MySQL connection
let db;
(async () => {
  db = await mysql.createConnection({
    host: 'localhost',      // change if remote DB
    user: 'root',           // your MySQL username
    password: 'velu123',           // your MySQL password
    database: 'blockchain_voting'
  });
  console.log('✅ MySQL Connected');
  await initBlockchain();
})();

// Blockchain Classes
class Vote {
  constructor(voterID, candidateID) {
    this.voterID = voterID;
    this.candidateID = candidateID;
    this.timestamp = Date.now();
  }
}

class Block {
  constructor(index, timestamp, votes, previousHash = '') {
    this.index = index;
    this.timestamp = timestamp;
    this.votes = votes;
    this.previousHash = previousHash;
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

  calculateHash() {
    return CryptoJS.SHA256(
      this.index + this.previousHash + this.timestamp + JSON.stringify(this.votes) + this.nonce
    ).toString();
  }

  mineBlock(difficulty) {
    const target = Array(difficulty + 1).join('0');
    while (this.hash.substring(0, difficulty) !== target) {
      this.nonce++;
      this.hash = this.calculateHash();
    }
  }
}

class Blockchain {
  constructor(difficulty) {
    this.chain = [];
    this.difficulty = difficulty;
  }

  async init() {
    const [rows] = await db.execute('SELECT * FROM blocks ORDER BY id ASC');
    if (rows.length === 0) {
      const genesisVote = new Vote('SYSTEM', 'GENESIS');
      const genesisBlock = new Block(0, Date.now(), [genesisVote], '0');
      await this.saveBlock(genesisBlock);
      console.log('🪙 Genesis block created');
      this.chain = [genesisBlock];
    } else {
      this.chain = rows.map(row => ({
        index: row.block_index,
        timestamp: row.timestamp,
        votes: JSON.parse(row.votes),
        previousHash: row.previous_hash,
        hash: row.hash,
        nonce: row.nonce
      }));
    }
  }

  getLatestBlock() {
    return this.chain[this.chain.length - 1];
  }

  async addVote(vote) {
    const newBlock = new Block(
      this.chain.length,
      Date.now(),
      [vote],
      this.getLatestBlock().hash
    );
    newBlock.mineBlock(this.difficulty);
    await this.saveBlock(newBlock);
    this.chain.push(newBlock);
  }

  async saveBlock(block) {
    await db.execute(
      'INSERT INTO blocks (block_index, timestamp, votes, previous_hash, hash, nonce) VALUES (?, ?, ?, ?, ?, ?)',
      [block.index, block.timestamp, JSON.stringify(block.votes), block.previousHash, block.hash, block.nonce]
    );
  }
}

const blockchain = new Blockchain(4);

async function initBlockchain() {
  await blockchain.init();
}

// API Routes
app.get('/chain', async (req, res) => {
  const [rows] = await db.execute('SELECT * FROM blocks ORDER BY id ASC');
  res.json(rows);
});

app.post('/vote', async (req, res) => {
  const { voterID, candidateID } = req.body;
  if (!voterID || !candidateID) {
    return res.status(400).json({ error: 'Missing data' });
  }
  const vote = new Vote(voterID, candidateID);
  await blockchain.addVote(vote);
  res.json({ message: '✅ Vote successfully added to blockchain and stored in MySQL' });
});

app.listen(5000, () => console.log('🚀 Server running on http://localhost:5000'));
