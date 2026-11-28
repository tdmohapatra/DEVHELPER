/**
 * Technical Knowledge Hub & Interview Preparation content model.
 *
 * Each entry supports simple explanation (`answer`), real-world use cases,
 * architecture diagrams, practical code examples, common mistakes, pros/cons,
 * interview follow-up Q&A, best practices, hands-on exercises, and quick revision notes.
 */

export type TopicId =
  | "csharp"
  | "oop"
  | "dotnet"
  | "architecture"
  | "security"
  | "caching"
  | "ai-rag"
  | "python-ds"
  | "react-frontend"
  | "azure"
  | "database"
  | "messaging"
  | "programming"
  | "dsa"
  | "system-design";

export type Level = "basic" | "intermediate" | "advanced";

export interface FollowUp {
  question: string;
  answer: string;
}

export interface Question {
  id: string;
  topic: TopicId;
  /** Grouping inside a topic, e.g. "Collections" or "Concurrency". */
  subtopic: string;
  level: Level;
  question: string;
  /** Simple explanation in Markdown. */
  answer: string;
  /** Language hint for the example, e.g. `csharp`, `python`, `typescript`, `sql`, `bash`. */
  language?: string;
  code?: string;
  /** ASCII or Mermaid-style architecture diagram. */
  diagram?: string;
  followUps?: FollowUp[];
  tags: string[];
  /** True for questions that come up in almost every interview on the topic. */
  mustKnow?: boolean;
  /** Structured learning sections. */
  useCases?: string[];
  commonMistakes?: string[];
  prosCons?: { pros: string[]; cons: string[] };
  bestPractices?: string[];
  exercises?: string[];
  revisionNotes?: string[];
}

export interface Topic {
  id: TopicId;
  label: string;
  description: string;
  /** Lucide icon name, resolved by the UI. */
  icon: string;
}

export const TOPICS: Topic[] = [
  { id: "dotnet", label: ".NET 10 & ASP.NET Core", description: "Minimal APIs, Middleware, DI, EF Core, Dapper, Hosting, Versioning", icon: "Layers" },
  { id: "csharp", label: "C#", description: "Language features, memory, async, LINQ, collections", icon: "Code2" },
  { id: "architecture", label: "Software Architecture", description: "Clean, Onion, Hexagonal, DDD, CQRS, MediatR, Saga, Outbox", icon: "Boxes" },
  { id: "security", label: "Auth & Security", description: "JWT, OAuth 2.0, OIDC, Keycloak, RBAC, CORS, CSRF, XSS, SQLi", icon: "ShieldCheck" },
  { id: "messaging", label: "Messaging & Distributed", description: "Kafka, RabbitMQ, NATS, SQS, Service Bus, SignalR, DLQ, Retries", icon: "MessagesSquare" },
  { id: "caching", label: "Caching & Redis", description: "In-Memory, Redis, Cache-Aside, Write-Through, Distributed Locks", icon: "HardDrive" },
  { id: "ai-rag", label: "AI, Vector DBs & RAG", description: "LLMs, Embeddings, RAG, Agents, Semantic Kernel, LangChain, Qdrant", icon: "Bot" },
  { id: "python-ds", label: "Python & Data Science", description: "Python, FastAPI, NumPy, Pandas, Scikit-learn, ML, Statistics", icon: "Braces" },
  { id: "react-frontend", label: "React & Frontend", description: "JS/TS, Hooks, Redux Toolkit, Router, Forms, Testing, Performance", icon: "Globe" },
  { id: "database", label: "Database Concepts", description: "SQL Server, Postgres, Oracle, MySQL, MongoDB, Indexing, Plans", icon: "Database" },
  { id: "oop", label: "OOP & SOLID", description: "Principles, SOLID, design patterns", icon: "Boxes" },
  { id: "azure", label: "Azure Cloud", description: "App hosting, storage, messaging, identity", icon: "Cloud" },
  { id: "programming", label: "Programming Craft", description: "Concurrency, testing, APIs, general engineering", icon: "Braces" },
  { id: "dsa", label: "DSA", description: "Data structures, algorithms, complexity", icon: "Binary" },
  { id: "system-design", label: "System Design", description: "Scaling, consistency, architecture", icon: "Network" },
];

export const LEVELS: { id: Level; label: string }[] = [
  { id: "basic", label: "Basic" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

export function topicById(id: TopicId): Topic | undefined {
  return TOPICS.find((t) => t.id === id);
}
