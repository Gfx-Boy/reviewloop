# ReviewLoop - Complete Backend Technical Specification

**Project:** ReviewLoop Full Backend Rebuild  
**Version:** 2.0  
**Date:** February 4, 2026  
**Decision:** Replace n8n + Airtable with custom backend

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Technology Stack](#technology-stack)
3. [Database Schema](#database-schema)
4. [API Endpoints](#api-endpoints)
5. [Telegram Bot Specification](#telegram-bot-specification)
6. [RAG AI System](#rag-ai-system)
7. [Background Jobs](#background-jobs)
8. [Payment Integration](#payment-integration)
9. [Security & Authentication](#security--authentication)
10. [Deployment Strategy](#deployment-strategy)
11. [Testing Requirements](#testing-requirements)
12. [Migration Plan](#migration-plan)

---

## Architecture Overview

### High-Level Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                      CLIENT LAYER                            │
├──────────────────────────────────────────────────────────────┤
│  Telegram Bot  │  Admin Dashboard  │  Customer Web Portal   │
│  (Reviewers)   │      (React)      │    (Future Phase)      │
└────────┬───────────────┬───────────────────┬─────────────────┘
         │               │                   │
         │               ▼                   │
         │    ┌─────────────────────┐       │
         │    │   Load Balancer     │       │
         │    │   (Nginx/Caddy)     │       │
         │    └──────────┬──────────┘       │
         │               │                   │
         └───────────────┼───────────────────┘
                         ▼
┌──────────────────────────────────────────────────────────────┐
│                   APPLICATION LAYER                          │
├──────────────────────────────────────────────────────────────┤
│                     FastAPI Backend                          │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  API Routes                                            │  │
│  │  - Auth          - Books       - Reviewers            │  │
│  │  - Reviews       - Assignments - Payments             │  │
│  │  - Webhooks      - Admin       - Health               │  │
│  └────────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Business Logic Services                               │  │
│  │  - ReviewGenerator  - AssignmentManager               │  │
│  │  - PaymentProcessor - NotificationService             │  │
│  └────────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Integrations                                          │  │
│  │  - TelegramBot   - WiseAPI    - GoogleDrive           │  │
│  │  - OpenAI        - Pinecone   - Email                 │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
                         │
         ┌───────────────┼───────────────┐
         ▼               ▼               ▼
┌─────────────┐ ┌──────────────┐ ┌──────────────┐
│  PostgreSQL │ │    Redis     │ │   Pinecone   │
│  (Main DB)  │ │ (Cache/Queue)│ │  (Vector DB) │
└─────────────┘ └──────────────┘ └──────────────┘
         │               │
         ▼               ▼
┌─────────────┐ ┌──────────────┐
│   Celery    │ │  Monitoring  │
│  (Workers)  │ │    Sentry    │
└─────────────┘ └──────────────┘
```

---

## Technology Stack

### Backend Framework
```
Language: Python 3.11+
Framework: FastAPI 0.109+
ASGI Server: Uvicorn
```

**Why FastAPI:**
- ✅ Fastest Python web framework
- ✅ Auto-generated API documentation (Swagger/OpenAPI)
- ✅ Built-in data validation (Pydantic)
- ✅ Async support (handles many connections)
- ✅ Type hints (better code quality)
- ✅ Easy to test
- ✅ Great ecosystem

### Database
```
Primary: PostgreSQL 15+
Cache: Redis 7+
Vector: Pinecone (managed) or Qdrant (self-hosted)
ORM: SQLAlchemy 2.0+
Migrations: Alembic
```

### Background Jobs
```
Task Queue: Celery 5.3+
Broker: Redis
Result Backend: Redis
Scheduler: Celery Beat
```

### AI/ML Stack
```
LLM: OpenAI GPT-4o
Embeddings: OpenAI text-embedding-3-small
Vector DB: Pinecone
Framework: LangChain (optional, for advanced RAG)
```

### Integrations
```
Telegram: python-telegram-bot 20.7+
Wise API: requests + custom client
Google Drive: google-api-python-client
Email: SendGrid or AWS SES
```

### DevOps
```
Containerization: Docker + Docker Compose
Hosting: Railway, Render, or AWS
CI/CD: GitHub Actions
Monitoring: Sentry (errors), Prometheus (metrics)
Logging: Structured logging (JSON) → Loki or CloudWatch
```

### Development Tools
```
Code Quality: Black (formatter), Ruff (linter)
Testing: Pytest, Faker, Factory Boy
API Testing: Postman/Insomnia collections
Load Testing: Locust
Documentation: Sphinx or MkDocs
```

---

## Database Schema

### Complete PostgreSQL Schema

```sql
-- Users Table (Admin Accounts)
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    role VARCHAR(50) NOT NULL DEFAULT 'admin', -- admin, superadmin
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Books Table
CREATE TABLE books (
    asin VARCHAR(20) PRIMARY KEY,
    title VARCHAR(500) NOT NULL,
    subtitle VARCHAR(500),
    description TEXT,
    product_url VARCHAR(500),
    price DECIMAL(10, 2),
    language VARCHAR(50) NOT NULL, -- English, Italian, French, German, Spanish
    nb_reviewers_needed INTEGER NOT NULL DEFAULT 10,
    status VARCHAR(50) NOT NULL DEFAULT 'pending', 
    -- pending, generating_reviews, reviews_ready, notifying, active, completed
    reviews_generated BOOLEAN DEFAULT FALSE,
    reviewers_notified BOOLEAN DEFAULT FALSE,
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Reviewers Table
CREATE TABLE reviewers (
    id SERIAL PRIMARY KEY,
    reviewer_id VARCHAR(50) UNIQUE NOT NULL, -- reviewloop_001, reviewloop_002
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    telegram_user_id BIGINT UNIQUE NOT NULL,
    telegram_username VARCHAR(255),
    amazon_user_id VARCHAR(255),
    language VARCHAR(50) NOT NULL,
    reading_preferences TEXT[], -- ["Fiction", "Mystery", "Romance"]
    payment_method VARCHAR(50) DEFAULT 'wise', -- wise, paypal
    payment_details JSONB, -- {wise_email: "...", recipient_id: "..."}
    batch_size INTEGER DEFAULT 1,
    batch_amount DECIMAL(10, 2),
    status VARCHAR(50) DEFAULT 'active', -- active, inactive, suspended
    total_assignments INTEGER DEFAULT 0,
    completed_assignments INTEGER DEFAULT 0,
    verified_reviews_count INTEGER DEFAULT 0, -- unpaid verified reviews
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Generated Reviews Table
CREATE TABLE generated_reviews (
    id SERIAL PRIMARY KEY,
    generation_id VARCHAR(100) UNIQUE NOT NULL,
    asin VARCHAR(20) REFERENCES books(asin) ON DELETE CASCADE,
    reviewer_id INTEGER REFERENCES reviewers(id) ON DELETE SET NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    status VARCHAR(50) NOT NULL DEFAULT 'generated', 
    -- generated, assigned, published, verified
    review_title VARCHAR(500) NOT NULL,
    review_text TEXT NOT NULL,
    persona_data JSONB, -- stores full persona details
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    assigned_at TIMESTAMP,
    published_at TIMESTAMP
);

CREATE INDEX idx_generated_reviews_asin ON generated_reviews(asin);
CREATE INDEX idx_generated_reviews_status ON generated_reviews(status);

-- Assignments Table
CREATE TABLE assignments (
    id SERIAL PRIMARY KEY,
    assignment_id VARCHAR(100) UNIQUE NOT NULL,
    book_id VARCHAR(20) REFERENCES books(asin) ON DELETE CASCADE,
    reviewer_id INTEGER REFERENCES reviewers(id) ON DELETE CASCADE,
    generation_id INTEGER REFERENCES generated_reviews(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    -- pending, confirmed, purchase_pending, purchased, 
    -- proof_pending, proof_submitted, verified, rejected
    notified_at TIMESTAMP,
    confirmed_at TIMESTAMP,
    book_price DECIMAL(10, 2),
    refund_sent BOOLEAN DEFAULT FALSE,
    refund_transaction_id VARCHAR(255),
    refund_sent_at TIMESTAMP,
    purchased_at TIMESTAMP,
    purchase_screenshot_url VARCHAR(500),
    purchase_screenshot_verified BOOLEAN DEFAULT FALSE,
    wait_until TIMESTAMP, -- purchased_at + 3 days
    proof_screenshot_url VARCHAR(500),
    proof_screenshot_verified BOOLEAN DEFAULT FALSE,
    verified_at TIMESTAMP,
    verified_by INTEGER REFERENCES users(id),
    payment_sent BOOLEAN DEFAULT FALSE,
    payment_id INTEGER REFERENCES payments(id),
    declined_at TIMESTAMP,
    declined_reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_assignments_reviewer ON assignments(reviewer_id);
CREATE INDEX idx_assignments_status ON assignments(status);
CREATE INDEX idx_assignments_book ON assignments(book_id);

-- Payments Table
CREATE TABLE payments (
    id SERIAL PRIMARY KEY,
    payment_id VARCHAR(100) UNIQUE NOT NULL,
    reviewer_id INTEGER REFERENCES reviewers(id) ON DELETE CASCADE,
    payment_type VARCHAR(50) NOT NULL, -- refund, batch
    total_amount DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(10) DEFAULT 'EUR',
    payment_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    -- pending, processing, completed, failed, cancelled
    wise_quote_id VARCHAR(255),
    wise_transfer_id VARCHAR(255),
    transaction_id VARCHAR(255),
    error_message TEXT,
    metadata JSONB, -- additional payment data
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    failed_at TIMESTAMP
);

CREATE INDEX idx_payments_reviewer ON payments(reviewer_id);
CREATE INDEX idx_payments_status ON payments(payment_status);

-- Review Corpus Table (for RAG - optional, can store in Pinecone only)
CREATE TABLE review_corpus (
    id SERIAL PRIMARY KEY,
    review_id VARCHAR(100) UNIQUE NOT NULL,
    language VARCHAR(50) NOT NULL,
    genre VARCHAR(100),
    rating INTEGER,
    review_title VARCHAR(500),
    review_text TEXT NOT NULL,
    length_category VARCHAR(50), -- ultra_short, short, medium, long
    style_category VARCHAR(50), -- casual, formal, enthusiastic, etc.
    embedding_vector VECTOR(1536), -- requires pgvector extension
    source VARCHAR(100), -- amazon, manual, scraped
    metadata JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_corpus_language ON review_corpus(language);
CREATE INDEX idx_corpus_genre ON review_corpus(genre);

-- System Logs Table (optional - for audit trail)
CREATE TABLE system_logs (
    id SERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50), -- book, reviewer, assignment, payment
    entity_id VARCHAR(100),
    user_id INTEGER REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    details JSONB,
    ip_address VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_logs_entity ON system_logs(entity_type, entity_id);
CREATE INDEX idx_logs_created ON system_logs(created_at);

-- Notifications Table (optional - track all notifications)
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    recipient_type VARCHAR(50) NOT NULL, -- reviewer, admin
    recipient_id INTEGER,
    channel VARCHAR(50) NOT NULL, -- telegram, email
    notification_type VARCHAR(100) NOT NULL,
    message TEXT NOT NULL,
    metadata JSONB,
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    delivered BOOLEAN DEFAULT FALSE,
    read BOOLEAN DEFAULT FALSE
);
```

### Relationships Diagram

```
users (1) ──> (many) books [created_by]
users (1) ──> (many) assignments [verified_by]

books (1) ──> (many) generated_reviews [asin]
books (1) ──> (many) assignments [book_id]

reviewers (1) ──> (many) generated_reviews [reviewer_id]
reviewers (1) ──> (many) assignments [reviewer_id]
reviewers (1) ──> (many) payments [reviewer_id]

generated_reviews (1) ──> (1) assignments [generation_id]

payments (1) ──> (many) assignments [payment_id]
```

---

## API Endpoints

### Complete API Specification

#### Authentication Endpoints

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "admin@reviewloop.com",
  "password": "SecurePassword123"
}

Response 200:
{
  "access_token": "eyJhbGc...",
  "refresh_token": "eyJhbGc...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": {
    "id": 1,
    "email": "admin@reviewloop.com",
    "full_name": "Admin User",
    "role": "admin"
  }
}
```

```http
POST /api/v1/auth/refresh
Authorization: Bearer {refresh_token}

Response 200:
{
  "access_token": "eyJhbGc...",
  "token_type": "bearer",
  "expires_in": 3600
}
```

```http
POST /api/v1/auth/logout
Authorization: Bearer {access_token}

Response 200:
{
  "message": "Successfully logged out"
}
```

---

#### Books Endpoints

```http
GET /api/v1/books
Authorization: Bearer {access_token}
Query params: ?language=English&status=active&page=1&limit=20

Response 200:
{
  "total": 45,
  "page": 1,
  "limit": 20,
  "data": [
    {
      "asin": "B08XYZ1234",
      "title": "The Great Book",
      "subtitle": "A Story of Adventure",
      "language": "English",
      "price": 9.99,
      "status": "active",
      "nb_reviewers_needed": 10,
      "reviews_generated": true,
      "reviewers_notified": true,
      "created_at": "2026-02-01T10:30:00Z"
    }
  ]
}
```

```http
POST /api/v1/books
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "asin": "B08XYZ1234",
  "title": "The Great Book",
  "subtitle": "A Story of Adventure",
  "description": "This book tells the story of...",
  "product_url": "https://amazon.com/dp/B08XYZ1234",
  "price": 9.99,
  "language": "English",
  "nb_reviewers_needed": 10
}

Response 201:
{
  "asin": "B08XYZ1234",
  "title": "The Great Book",
  "status": "pending",
  "message": "Book created successfully"
}
```

```http
GET /api/v1/books/{asin}
Authorization: Bearer {access_token}

Response 200:
{
  "asin": "B08XYZ1234",
  "title": "The Great Book",
  "subtitle": "A Story of Adventure",
  "description": "This book tells the story of...",
  "product_url": "https://amazon.com/dp/B08XYZ1234",
  "price": 9.99,
  "language": "English",
  "nb_reviewers_needed": 10,
  "status": "active",
  "reviews": {
    "generated": 10,
    "assigned": 7,
    "published": 4,
    "verified": 3
  },
  "created_at": "2026-02-01T10:30:00Z",
  "updated_at": "2026-02-01T10:30:00Z"
}
```

```http
PUT /api/v1/books/{asin}
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "price": 12.99,
  "nb_reviewers_needed": 15
}

Response 200:
{
  "asin": "B08XYZ1234",
  "message": "Book updated successfully"
}
```

```http
DELETE /api/v1/books/{asin}
Authorization: Bearer {access_token}

Response 200:
{
  "message": "Book deleted successfully"
}
```

---

#### Reviews Endpoints

```http
POST /api/v1/reviews/generate
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "asin": "B08XYZ1234",
  "num_reviews": 10
}

Response 202:
{
  "task_id": "task_abc123",
  "status": "processing",
  "message": "Review generation started. Check /api/v1/tasks/{task_id} for status"
}
```

```http
GET /api/v1/reviews
Authorization: Bearer {access_token}
Query params: ?asin=B08XYZ1234&status=generated&page=1&limit=20

Response 200:
{
  "total": 10,
  "page": 1,
  "limit": 20,
  "data": [
    {
      "id": 123,
      "generation_id": "gen_persona1_B08XYZ1234_202602041030",
      "asin": "B08XYZ1234",
      "rating": 5,
      "status": "generated",
      "review_title": "Couldn't put it down!",
      "review_text": "I started reading this on my commute and...",
      "reviewer_id": null,
      "created_at": "2026-02-04T10:30:00Z"
    }
  ]
}
```

```http
GET /api/v1/reviews/{id}
Authorization: Bearer {access_token}

Response 200:
{
  "id": 123,
  "generation_id": "gen_persona1_B08XYZ1234_202602041030",
  "asin": "B08XYZ1234",
  "rating": 5,
  "status": "assigned",
  "review_title": "Couldn't put it down!",
  "review_text": "I started reading this on my commute and...",
  "reviewer_id": 45,
  "reviewer_name": "John Doe",
  "persona_data": {
    "age_range": "30s",
    "style": "casual",
    "quirks": ["uses emojis"]
  },
  "created_at": "2026-02-04T10:30:00Z",
  "assigned_at": "2026-02-04T11:00:00Z"
}
```

---

#### Reviewers Endpoints

```http
GET /api/v1/reviewers
Authorization: Bearer {access_token}
Query params: ?language=English&status=active&page=1&limit=20

Response 200:
{
  "total": 87,
  "page": 1,
  "limit": 20,
  "data": [
    {
      "id": 45,
      "reviewer_id": "reviewloop_045",
      "name": "John Doe",
      "email": "john@example.com",
      "telegram_username": "@johndoe",
      "language": "English",
      "status": "active",
      "total_assignments": 23,
      "completed_assignments": 21,
      "verified_reviews_count": 2,
      "batch_size": 10,
      "batch_amount": 50.00,
      "created_at": "2025-12-01T10:00:00Z"
    }
  ]
}
```

```http
POST /api/v1/reviewers
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "name": "John Doe",
  "email": "john@example.com",
  "telegram_user_id": 123456789,
  "telegram_username": "johndoe",
  "language": "English",
  "payment_method": "wise",
  "payment_details": {
    "wise_email": "john@example.com"
  },
  "batch_size": 10,
  "batch_amount": 50.00,
  "reading_preferences": ["Fiction", "Mystery"]
}

Response 201:
{
  "id": 45,
  "reviewer_id": "reviewloop_045",
  "message": "Reviewer created successfully"
}
```

```http
GET /api/v1/reviewers/{id}
Authorization: Bearer {access_token}

Response 200:
{
  "id": 45,
  "reviewer_id": "reviewloop_045",
  "name": "John Doe",
  "email": "john@example.com",
  "telegram_user_id": 123456789,
  "telegram_username": "johndoe",
  "amazon_user_id": "john-amazon-123",
  "language": "English",
  "reading_preferences": ["Fiction", "Mystery"],
  "payment_method": "wise",
  "payment_details": {
    "wise_email": "john@example.com",
    "recipient_id": "wise_12345"
  },
  "batch_size": 10,
  "batch_amount": 50.00,
  "status": "active",
  "statistics": {
    "total_assignments": 23,
    "completed_assignments": 21,
    "verified_reviews_count": 2,
    "pending_payment": 100.00,
    "total_earned": 1050.00
  },
  "created_at": "2025-12-01T10:00:00Z"
}
```

```http
GET /api/v1/reviewers/{id}/assignments
Authorization: Bearer {access_token}
Query params: ?status=verified&page=1&limit=20

Response 200:
{
  "total": 23,
  "data": [...]
}
```

---

#### Assignments Endpoints

```http
GET /api/v1/assignments
Authorization: Bearer {access_token}
Query params: ?reviewer_id=45&status=pending&page=1&limit=20

Response 200:
{
  "total": 15,
  "page": 1,
  "limit": 20,
  "data": [...]
}
```

```http
POST /api/v1/assignments/accept
Content-Type: application/json

{
  "assignment_id": "assign_abc123",
  "reviewer_id": 45,
  "review_id": 123
}

Response 200:
{
  "assignment_id": "assign_abc123",
  "status": "confirmed",
  "review": {
    "title": "Couldn't put it down!",
    "text": "I started reading..."
  },
  "message": "Assignment accepted successfully"
}

Response 409 (if already assigned):
{
  "error": "Assignment already taken",
  "message": "This review has been assigned to another reviewer"
}
```

```http
POST /api/v1/assignments/{id}/decline
Content-Type: application/json

{
  "reason": "Not interested in this genre"
}

Response 200:
{
  "message": "Assignment declined"
}
```

```http
PUT /api/v1/assignments/{id}/purchase-screenshot
Authorization: Bearer {access_token}
Content-Type: multipart/form-data

file: [screenshot.jpg]

Response 200:
{
  "message": "Purchase screenshot uploaded",
  "screenshot_url": "https://drive.google.com/file/d/..."
}
```

```http
PUT /api/v1/assignments/{id}/verify-purchase
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "verified": true
}

Response 200:
{
  "message": "Purchase verified. Refund will be processed."
}
```

```http
PUT /api/v1/assignments/{id}/proof-screenshot
Content-Type: multipart/form-data

file: [proof.jpg]

Response 200:
{
  "message": "Proof screenshot uploaded",
  "screenshot_url": "https://drive.google.com/file/d/..."
}
```

```http
PUT /api/v1/assignments/{id}/verify-proof
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "verified": true
}

Response 200:
{
  "message": "Review proof verified",
  "payment_status": "Batch payment will be processed when threshold is reached (8/10)"
}

Or if batch threshold reached:
{
  "message": "Review proof verified",
  "payment_status": "Batch payment initiated",
  "payment_id": "pay_xyz789"
}
```

---

#### Payments Endpoints

```http
GET /api/v1/payments
Authorization: Bearer {access_token}
Query params: ?reviewer_id=45&payment_type=batch&status=completed&page=1&limit=20

Response 200:
{
  "total": 12,
  "page": 1,
  "limit": 20,
  "data": [
    {
      "id": 567,
      "payment_id": "pay_xyz789",
      "reviewer_id": 45,
      "payment_type": "batch",
      "total_amount": 50.00,
      "currency": "EUR",
      "payment_status": "completed",
      "transaction_id": "wise_tr_12345",
      "created_at": "2026-02-03T14:20:00Z",
      "completed_at": "2026-02-03T14:25:00Z"
    }
  ]
}
```

```http
POST /api/v1/payments/refund
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "assignment_id": "assign_abc123"
}

Response 202:
{
  "payment_id": "pay_ref_123",
  "status": "processing",
  "message": "Refund initiated"
}
```

```http
POST /api/v1/payments/batch
Authorization: Bearer {access_token}
Content-Type: application/json

{
  "reviewer_id": 45
}

Response 202:
{
  "payment_id": "pay_batch_456",
  "status": "processing",
  "amount": 50.00,
  "assignments_count": 10,
  "message": "Batch payment initiated"
}
```

```http
GET /api/v1/payments/{id}
Authorization: Bearer {access_token}

Response 200:
{
  "id": 567,
  "payment_id": "pay_xyz789",
  "reviewer_id": 45,
  "reviewer_name": "John Doe",
  "payment_type": "batch",
  "total_amount": 50.00,
  "currency": "EUR",
  "payment_status": "completed",
  "wise_quote_id": "wise_quote_123",
  "wise_transfer_id": "wise_tr_12345",
  "transaction_id": "wise_tr_12345",
  "assignments": [
    {"assignment_id": "assign_001", "book_title": "Book 1"},
    {"assignment_id": "assign_002", "book_title": "Book 2"}
  ],
  "created_at": "2026-02-03T14:20:00Z",
  "completed_at": "2026-02-03T14:25:00Z"
}
```

---

#### Webhook Endpoints

```http
POST /api/v1/webhooks/telegram
Content-Type: application/json

{
  "update_id": 123456789,
  "message": {
    "message_id": 1234,
    "from": {
      "id": 123456789,
      "first_name": "John",
      "username": "johndoe"
    },
    "chat": {
      "id": 123456789,
      "type": "private"
    },
    "text": "/start"
  }
}

Response 200:
{
  "ok": true
}
```

---

#### Admin Endpoints

```http
GET /api/v1/admin/dashboard
Authorization: Bearer {access_token}

Response 200:
{
  "statistics": {
    "total_books": 45,
    "active_books": 23,
    "total_reviewers": 87,
    "active_reviewers": 76,
    "total_assignments": 456,
    "pending_assignments": 34,
    "completed_assignments": 389,
    "pending_verifications": 12,
    "pending_payments": 5,
    "total_payments_this_month": 2345.67
  },
  "recent_activity": [
    {
      "type": "assignment_verified",
      "message": "John Doe's review for 'The Great Book' verified",
      "timestamp": "2026-02-04T10:30:00Z"
    }
  ]
}
```

```http
GET /api/v1/admin/tasks
Authorization: Bearer {access_token}

Response 200:
{
  "tasks": [
    {
      "type": "verify_purchases",
      "count": 5,
      "priority": "high"
    },
    {
      "type": "verify_proofs",
      "count": 8,
      "priority": "high"
    },
    {
      "type": "review_generation_failed",
      "count": 1,
      "priority": "medium"
    }
  ]
}
```

---

#### System Endpoints

```http
GET /api/v1/health
Response 200:
{
  "status": "healthy",
  "version": "2.0.0",
  "database": "connected",
  "redis": "connected",
  "celery": "running"
}
```

```http
GET /api/v1/tasks/{task_id}
Authorization: Bearer {access_token}

Response 200:
{
  "task_id": "task_abc123",
  "status": "completed",
  "result": {
    "reviews_generated": 10,
    "asin": "B08XYZ1234"
  },
  "created_at": "2026-02-04T10:30:00Z",
  "completed_at": "2026-02-04T10:31:23Z"
}
```

---

## Telegram Bot Specification

### Bot Commands

**Admin Commands:**
```
/start - Start bot and get welcome message
/newbook - Add a new book to the system
/status - View system status and statistics
/help - Show help message
```

**Reviewer Commands:**
```
/start - Register as reviewer
/mystats - View personal statistics
/help - Show help message
```

### Conversation Flows

#### Admin Flow: Add New Book

```
Admin: /newbook

Bot: 📚 Add a New Book

Please send the book details in this format:

━━━━━━━━━━━━━━━━━━━━
📖 Title: [Book Title]
📝 Subtitle: [Book Subtitle]
📄 Description: [Book Description]
🔢 Reviews needed: [Number]
🌍 Language: [English/Italian/French/German/Spanish]
💰 Price: [Price in EUR]
🔗 ASIN: [Amazon ASIN]
━━━━━━━━━━━━━━━━━━━━

Admin: [sends formatted message]

Bot: 📋 Book Summary

📖 Title: The Great Book
📝 Subtitle: A Story
💰 Price: €9.99
🌍 Language: English
🔢 Reviews: 10
🔗 ASIN: B08XYZ1234

Confirm creation?
[✅ Confirm] [❌ Cancel]

Admin: [clicks Confirm]

Bot: ✅ Book created successfully!

Status: Generating reviews...
This may take 30-60 seconds.

[Later - when reviews are done]

Bot: 🎉 Reviews ready for "The Great Book"

✅ 10 reviews generated
📣 Ready to notify reviewers

[📣 Notify Reviewers Now] [⏸️ Notify Later]
```

#### Reviewer Flow: Accept Assignment

```
Bot → Reviewer: 📚 New Book Review Request

Title: The Great Book
Language: English
Price: €9.99 (refund after purchase)
Payment: €5 after verified review

Would you like to review this book?
[✅ Accept] [❌ Decline]

Reviewer: [clicks Accept]

Bot: ✅ Assignment confirmed!

Here's your review to post:

━━━━━━━━━━━━━━━━━━━━
Title:
Couldn't put it down!

Review:
I started reading this on my commute and couldn't stop. Great story, well-written characters...
━━━━━━━━━━━━━━━━━━━━

Instructions:
1. Purchase the book on Amazon
2. Send me a screenshot of your order
3. Read the book (or skim it)
4. After 3 days, post this review
5. Send me a screenshot of your published review

[📸 Send Purchase Screenshot]

Reviewer: [sends screenshot]

Bot: ✅ Purchase screenshot received!

Processing your refund...

[Later]

Bot: 💰 Refund sent!

€9.99 has been sent to your Wise account.
Please wait 3 days before posting your review.

I'll remind you on February 7th.

[3 days later]

Bot: 🔔 Reminder: Time to post your review!

Book: The Great Book

Remember to post the review I sent you earlier.
Send me a screenshot when done!

[📸 Send Review Screenshot]

Reviewer: [sends screenshot]

Bot: ✅ Proof received!

Your screenshot is under review.
You'll be paid once verified.

[After admin verification]

Bot: ✅ Review verified!

Great work! This counts toward your batch payment.
Progress: 8/10 reviews
Payment: €40 accumulated, €10 more to go!
```

### Button Callbacks

```python
# Accept/Decline assignment
callback_data = f"accept_{assignment_id}"
callback_data = f"decline_{assignment_id}"

# Upload screenshots
callback_data = f"upload_purchase_{assignment_id}"
callback_data = f"upload_proof_{assignment_id}"

# Admin actions
callback_data = f"notify_reviewers_{asin}"
callback_data = f"verify_purchase_{assignment_id}"
callback_data = f"verify_proof_{assignment_id}"
```

---

## RAG AI System

### Architecture

```
┌─────────────────────────────────────────────────┐
│           Review Corpus Collection              │
│  - Scrape 5,000+ real Amazon reviews            │
│  - English: 2,000 | Italian: 1,000              │
│  - French: 1,000 | German: 500 | Spanish: 500   │
│  - Tag by: genre, style, length, rating         │
└───────────────────┬─────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────┐
│         Create Embeddings (OpenAI)              │
│  Model: text-embedding-3-small (1536 dim)       │
│  Cost: ~$0.13 per 1M tokens                     │
│  Time: ~10 minutes for 5,000 reviews            │
└───────────────────┬─────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────┐
│       Store in Vector Database (Pinecone)       │
│  Index: reviewloop-reviews                      │
│  Metadata: language, genre, style, length       │
│  Search: Cosine similarity, top_k=20            │
└───────────────────┬─────────────────────────────┘
                    │
                    ▼
┌─────────────────────────────────────────────────┐
│            Generation Workflow                  │
│                                                 │
│  1. Get book details (title, description, etc.) │
│  2. Create search query                         │
│  3. Query vector DB (top 20 similar reviews)    │
│  4. Build RAG prompt with examples              │
│  5. Call GPT-4o to generate reviews             │
│  6. Validate output (quality check)             │
│  7. Save to database                            │
└─────────────────────────────────────────────────┘
```

### RAG Prompt Template

```python
SYSTEM_PROMPT = """You are an expert at writing authentic Amazon book reviews.

You will be given:
1. Real Amazon reviews as examples
2. Book information

Your task: Write {num_reviews} reviews in {language} that sound like the examples.

CRITICAL RULES:
- Each review must sound like a DIFFERENT person
- Vary style, length, tone, and approach
- Use natural language (not perfect grammar)
- Include specific details about the book
- Mix ratings (mostly 5 stars, some 4 stars)
- Follow the patterns from the example reviews

Return ONLY a JSON array:
[
  {{
    "title": "Review title",
    "text": "Review text...",
    "rating": 5
  }}
]"""

USER_PROMPT_TEMPLATE = """Book Information:
Title: {title}
Subtitle: {subtitle}
Description: {description}
Language: {language}

Here are 20 real {language} Amazon reviews for similar books:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{example_reviews}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Now write {num_reviews} reviews for the book above.
Make them sound like the examples.
Vary the style - some short, some long, some casual, some detailed.

Return JSON array only."""
```

### Quality Validation

```python
def validate_review_quality(review: dict) -> dict:
    """
    Validates review quality and returns score + issues
    """
    score = 1.0
    issues = []
    
    # Check length
    text_length = len(review['text'].split())
    if text_length < 20:
        score -= 0.3
        issues.append("Too short (< 20 words)")
    elif text_length > 200:
        score -= 0.2
        issues.append("Too long (> 200 words)")
    
    # Check for AI markers
    ai_markers = [
        "as an ai", "i cannot", "i'm unable",
        "in conclusion", "in summary", "overall,"
    ]
    if any(marker in review['text'].lower() for marker in ai_markers):
        score -= 0.5
        issues.append("Contains AI markers")
    
    # Check language consistency
    if review.get('language') == 'English':
        if not review['text'].isascii():
            score -= 0.2
            issues.append("Contains non-ASCII characters")
    
    # Check for completeness
    if not review.get('title') or not review.get('text'):
        score -= 0.5
        issues.append("Missing title or text")
    
    # Check rating
    if review.get('rating') not in [3, 4, 5]:
        score -= 0.3
        issues.append("Invalid rating")
    
    return {
        "score": max(0, score),
        "passed": score >= 0.7,
        "issues": issues
    }
```

---

## Background Jobs

### Celery Tasks

```python
# app/tasks/reviews.py

@celery_app.task(bind=True, max_retries=3)
def generate_reviews_task(self, book_asin: str, num_reviews: int = 10):
    """
    Background task to generate reviews using RAG
    """
    try:
        # Get book from database
        book = get_book(book_asin)
        
        # Generate reviews
        reviews = rag_generator.generate_reviews(
            title=book.title,
            subtitle=book.subtitle,
            description=book.description,
            language=book.language,
            num_reviews=num_reviews
        )
        
        # Validate quality
        validated = [r for r in reviews if validate_review_quality(r)['passed']]
        
        if len(validated) < num_reviews:
            # Retry with more reviews
            raise ValueError(f"Only {len(validated)}/{num_reviews} passed quality check")
        
        # Save to database
        for review in validated[:num_reviews]:
            save_review(review, book_asin)
        
        # Update book status
        update_book_status(book_asin, "reviews_ready")
        
        # Notify admin
        notify_admin_telegram(
            f"✅ Generated {num_reviews} reviews for '{book.title}'"
        )
        
        return {
            "status": "success",
            "reviews_generated": num_reviews
        }
        
    except Exception as e:
        logger.error(f"Review generation failed: {e}")
        self.retry(countdown=60)  # Retry after 1 minute


@celery_app.task
def notify_reviewers_task(book_asin: str):
    """
    Send notifications to reviewers based on language and preferences
    """
    book = get_book(book_asin)
    
    # Get available reviews
    reviews = get_available_reviews(book_asin)
    
    # Get matching reviewers
    reviewers = get_active_reviewers(
        language=book.language,
        # Future: filter by reading_preferences
    )
    
    # Randomize notification times (spread over 4 hours)
    for reviewer in reviewers:
        delay_seconds = random.randint(0, 4 * 3600)
        send_notification_delayed.apply_async(
            args=[reviewer.id, book_asin, reviews[0].id],
            countdown=delay_seconds
        )
    
    # Update book status
    update_book_status(book_asin, "notifying")
    
    return {
        "status": "success",
        "reviewers_notified": len(reviewers)
    }


@celery_app.task
def send_notification_delayed(reviewer_id: int, book_asin: str, review_id: int):
    """
    Send notification to a specific reviewer (delayed)
    """
    reviewer = get_reviewer(reviewer_id)
    book = get_book(book_asin)
    review = get_review(review_id)
    
    # Create assignment (pending)
    assignment = create_assignment(
        reviewer_id=reviewer_id,
        book_asin=book_asin,
        review_id=review_id,
        status="pending"
    )
    
    # Send Telegram message
    telegram_bot.send_notification(
        chat_id=reviewer.telegram_user_id,
        book=book,
        assignment_id=assignment.id
    )
    
    return {"status": "sent"}


@celery_app.task
def process_refund_payment(assignment_id: str):
    """
    Process book refund via Wise API
    """
    assignment = get_assignment(assignment_id)
    reviewer = get_reviewer(assignment.reviewer_id)
    
    # Create payment record
    payment = create_payment(
        reviewer_id=reviewer.id,
        payment_type="refund",
        total_amount=assignment.book_price,
        payment_status="processing"
    )
    
    try:
        # Wise API calls
        wise_client = WiseClient()
        
        # 1. Get or create recipient
        recipient_id = wise_client.get_or_create_recipient(
            email=reviewer.payment_details['wise_email'],
            name=reviewer.name
        )
        
        # 2. Create quote
        quote = wise_client.create_quote(
            amount=assignment.book_price,
            currency="EUR",
            recipient_id=recipient_id
        )
        
        # 3. Create transfer
        transfer = wise_client.create_transfer(
            quote_id=quote['id'],
            recipient_id=recipient_id,
            reference=f"Refund for assignment {assignment_id}"
        )
        
        # 4. Fund transfer (if auto-funding enabled)
        wise_client.fund_transfer(transfer['id'])
        
        # Update payment
        update_payment(payment.id, {
            "payment_status": "completed",
            "wise_quote_id": quote['id'],
            "wise_transfer_id": transfer['id'],
            "transaction_id": transfer['id'],
            "completed_at": datetime.utcnow()
        })
        
        # Update assignment
        update_assignment(assignment_id, {
            "refund_sent": True,
            "refund_transaction_id": transfer['id'],
            "refund_sent_at": datetime.utcnow()
        })
        
        # Notify reviewer
        telegram_bot.send_message(
            chat_id=reviewer.telegram_user_id,
            text=f"💰 Refund sent!\n\n€{assignment.book_price} has been sent to your Wise account."
        )
        
        return {"status": "success", "transfer_id": transfer['id']}
        
    except Exception as e:
        logger.error(f"Refund payment failed: {e}")
        update_payment(payment.id, {
            "payment_status": "failed",
            "error_message": str(e),
            "failed_at": datetime.utcnow()
        })
        
        # Notify admin
        notify_admin_telegram(
            f"⚠️ Refund failed for {reviewer.name}\nError: {e}"
        )
        
        raise


@celery_app.task
def process_batch_payment(reviewer_id: int):
    """
    Process batch payment when threshold is reached
    """
    reviewer = get_reviewer(reviewer_id)
    
    # Get unpaid verified assignments
    assignments = get_verified_unpaid_assignments(reviewer_id)
    
    if len(assignments) < reviewer.batch_size:
        return {"status": "threshold_not_reached"}
    
    # Create payment record
    payment = create_payment(
        reviewer_id=reviewer.id,
        payment_type="batch",
        total_amount=reviewer.batch_amount,
        payment_status="processing"
    )
    
    try:
        # Wise API calls (same as refund)
        wise_client = WiseClient()
        
        recipient_id = wise_client.get_or_create_recipient(
            email=reviewer.payment_details['wise_email'],
            name=reviewer.name
        )
        
        quote = wise_client.create_quote(
            amount=reviewer.batch_amount,
            currency="EUR",
            recipient_id=recipient_id
        )
        
        transfer = wise_client.create_transfer(
            quote_id=quote['id'],
            recipient_id=recipient_id,
            reference=f"Batch payment for {len(assignments)} reviews"
        )
        
        wise_client.fund_transfer(transfer['id'])
        
        # Update payment
        update_payment(payment.id, {
            "payment_status": "completed",
            "wise_transfer_id": transfer['id'],
            "transaction_id": transfer['id'],
            "completed_at": datetime.utcnow()
        })
        
        # Update all assignments
        for assignment in assignments:
            update_assignment(assignment.id, {
                "payment_sent": True,
                "payment_id": payment.id
            })
        
        # Reset reviewer verified_reviews_count
        update_reviewer(reviewer_id, {
            "verified_reviews_count": 0
        })
        
        # Notify reviewer
        telegram_bot.send_message(
            chat_id=reviewer.telegram_user_id,
            text=f"🎉 Batch payment sent!\n\n€{reviewer.batch_amount} for {len(assignments)} verified reviews."
        )
        
        return {
            "status": "success",
            "amount": reviewer.batch_amount,
            "assignments_count": len(assignments)
        }
        
    except Exception as e:
        logger.error(f"Batch payment failed: {e}")
        update_payment(payment.id, {
            "payment_status": "failed",
            "error_message": str(e),
            "failed_at": datetime.utcnow()
        })
        
        notify_admin_telegram(
            f"⚠️ Batch payment failed for {reviewer.name}\nError: {e}"
        )
        
        raise


# Scheduled task (runs daily at 10:00 AM)
@celery_app.task
def send_daily_reminders():
    """
    Send reminders for assignments past due date
    """
    # Get assignments where wait_until has passed and no proof submitted
    due_assignments = get_assignments_needing_reminder()
    
    for assignment in due_assignments:
        reviewer = get_reviewer(assignment.reviewer_id)
        book = get_book(assignment.book_id)
        
        telegram_bot.send_message(
            chat_id=reviewer.telegram_user_id,
            text=f"🔔 Reminder: Time to post your review!\n\n"
                 f"Book: {book.title}\n\n"
                 f"Please post the review and send me a screenshot."
        )
    
    return {
        "status": "success",
        "reminders_sent": len(due_assignments)
    }


# Celery Beat Schedule
celery_app.conf.beat_schedule = {
    'send-daily-reminders': {
        'task': 'app.tasks.reviews.send_daily_reminders',
        'schedule': crontab(hour=10, minute=0),  # 10:00 AM daily
    },
}
```

---

## Payment Integration

### Wise API Implementation

```python
# app/integrations/wise.py

import requests
from typing import Dict, Optional

class WiseClient:
    """
    Wise API client for handling payments
    """
    
    def __init__(self, api_token: str, profile_id: int, sandbox: bool = False):
        self.api_token = api_token
        self.profile_id = profile_id
        self.base_url = (
            "https://api.sandbox.transferwise.tech" if sandbox
            else "https://api.wise.com"
        )
        self.headers = {
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json"
        }
    
    def get_or_create_recipient(
        self, 
        email: str, 
        name: str, 
        currency: str = "EUR"
    ) -> str:
        """
        Get existing recipient or create new one
        """
        # Check if recipient exists
        response = requests.get(
            f"{self.base_url}/v1/accounts",
            headers=self.headers,
            params={"profile": self.profile_id}
        )
        response.raise_for_status()
        
        accounts = response.json()
        for account in accounts:
            if account.get('email') == email:
                return account['id']
        
        # Create new recipient
        payload = {
            "currency": currency,
            "type": "email",
            "profile": self.profile_id,
            "accountHolderName": name,
            "details": {
                "email": email
            }
        }
        
        response = requests.post(
            f"{self.base_url}/v1/accounts",
            headers=self.headers,
            json=payload
        )
        response.raise_for_status()
        
        return response.json()['id']
    
    def create_quote(
        self, 
        amount: float, 
        currency: str = "EUR",
        source_currency: str = "EUR"
    ) -> Dict:
        """
        Create a quote for the transfer
        """
        payload = {
            "profile": self.profile_id,
            "source": source_currency,
            "target": currency,
            "rateType": "FIXED",
            "targetAmount": amount,
            "type": "BALANCE_PAYOUT"
        }
        
        response = requests.post(
            f"{self.base_url}/v2/quotes",
            headers=self.headers,
            json=payload
        )
        response.raise_for_status()
        
        return response.json()
    
    def create_transfer(
        self, 
        quote_id: str, 
        recipient_id: str, 
        reference: str
    ) -> Dict:
        """
        Create a transfer using a quote
        """
        payload = {
            "targetAccount": recipient_id,
            "quoteUuid": quote_id,
            "customerTransactionId": f"{int(time.time())}",
            "details": {
                "reference": reference
            }
        }
        
        response = requests.post(
            f"{self.base_url}/v1/transfers",
            headers=self.headers,
            json=payload
        )
        response.raise_for_status()
        
        return response.json()
    
    def fund_transfer(self, transfer_id: str) -> Dict:
        """
        Fund a transfer from Wise balance
        """
        payload = {
            "type": "BALANCE"
        }
        
        response = requests.post(
            f"{self.base_url}/v3/profiles/{self.profile_id}/transfers/{transfer_id}/payments",
            headers=self.headers,
            json=payload
        )
        response.raise_for_status()
        
        return response.json()
    
    def get_transfer_status(self, transfer_id: str) -> str:
        """
        Check transfer status
        """
        response = requests.get(
            f"{self.base_url}/v1/transfers/{transfer_id}",
            headers=self.headers
        )
        response.raise_for_status()
        
        return response.json()['status']
```

---

## Security & Authentication

### JWT Authentication

```python
# app/auth/jwt.py

from datetime import datetime, timedelta
from jose import JWTError, jwt
from passlib.context import CryptContext

SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60
REFRESH_TOKEN_EXPIRE_DAYS = 30

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "type": "access"})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def create_refresh_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire, "type": "refresh"})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def verify_token(token: str, expected_type: str = "access"):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("type") != expected_type:
            raise JWTError("Invalid token type")
        return payload
    except JWTError:
        return None
```

### API Key Authentication (for Telegram Webhook)

```python
# app/auth/api_key.py

from fastapi import Security, HTTPException
from fastapi.security import APIKeyHeader

API_KEY_NAME = "X-API-Key"
api_key_header = APIKeyHeader(name=API_KEY_NAME)

def verify_api_key(api_key: str = Security(api_key_header)):
    if api_key != os.getenv("TELEGRAM_WEBHOOK_SECRET"):
        raise HTTPException(
            status_code=403,
            detail="Invalid API Key"
        )
    return api_key
```

### Rate Limiting

```python
# app/middleware/rate_limit.py

from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

limiter = Limiter(key_func=get_remote_address)

# Usage in FastAPI
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# On endpoints:
@app.post("/api/v1/assignments/accept")
@limiter.limit("10/minute")
async def accept_assignment(...):
    ...
```

---

## Deployment Strategy

### Docker Configuration

```dockerfile
# Dockerfile

FROM python:3.11-slim

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY . .

# Run migrations on startup (in docker-compose)
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

```yaml
# docker-compose.yml

version: '3.8'

services:
  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      - DATABASE_URL=postgresql://user:pass@db:5432/reviewloop
      - REDIS_URL=redis://redis:6379/0
      - SECRET_KEY=${SECRET_KEY}
      - OPENAI_API_KEY=${OPENAI_API_KEY}
    depends_on:
      - db
      - redis
    restart: unless-stopped
  
  worker:
    build: .
    command: celery -A app.celery_app worker --loglevel=info
    environment:
      - DATABASE_URL=postgresql://user:pass@db:5432/reviewloop
      - REDIS_URL=redis://redis:6379/0
    depends_on:
      - db
      - redis
    restart: unless-stopped
  
  beat:
    build: .
    command: celery -A app.celery_app beat --loglevel=info
    environment:
      - DATABASE_URL=postgresql://user:pass@db:5432/reviewloop
      - REDIS_URL=redis://redis:6379/0
    depends_on:
      - redis
    restart: unless-stopped
  
  db:
    image: postgres:15-alpine
    environment:
      - POSTGRES_USER=reviewloop
      - POSTGRES_PASSWORD=${DB_PASSWORD}
      - POSTGRES_DB=reviewloop
    volumes:
      - postgres_data:/var/lib/postgresql/data
    restart: unless-stopped
  
  redis:
    image: redis:7-alpine
    restart: unless-stopped

volumes:
  postgres_data:
```

### Railway Deployment

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Initialize project
railway init

# Link to project
railway link

# Set environment variables
railway variables set DATABASE_URL="postgresql://..."
railway variables set REDIS_URL="redis://..."
railway variables set SECRET_KEY="..."
railway variables set OPENAI_API_KEY="..."

# Deploy
railway up
```

---

## Testing Requirements

### Test Coverage Goals

- **Unit Tests:** 80%+ coverage
- **Integration Tests:** All API endpoints
- **End-to-End Tests:** Critical user flows

### Test Examples

```python
# tests/test_assignments.py

import pytest
from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)

def test_accept_assignment_success():
    """Test successful assignment acceptance"""
    response = client.post(
        "/api/v1/assignments/accept",
        json={
            "assignment_id": "assign_123",
            "reviewer_id": 45,
            "review_id": 123
        }
    )
    assert response.status_code == 200
    assert response.json()["status"] == "confirmed"

def test_accept_assignment_race_condition():
    """Test that race condition is prevented"""
    # Create assignment
    assignment_id = "assign_123"
    
    # Two reviewers try to accept simultaneously
    import threading
    results = []
    
    def accept(reviewer_id):
        response = client.post(
            "/api/v1/assignments/accept",
            json={
                "assignment_id": assignment_id,
                "reviewer_id": reviewer_id,
                "review_id": 123
            }
        )
        results.append(response.status_code)
    
    t1 = threading.Thread(target=accept, args=(45,))
    t2 = threading.Thread(target=accept, args=(46,))
    
    t1.start()
    t2.start()
    t1.join()
    t2.join()
    
    # One should succeed (200), one should fail (409)
    assert 200 in results
    assert 409 in results

def test_batch_payment_threshold():
    """Test batch payment is triggered when threshold reached"""
    reviewer_id = 45
    
    # Verify 9 assignments
    for i in range(9):
        verify_assignment(f"assign_{i}", reviewer_id)
    
    # Check no payment yet
    payments = get_payments(reviewer_id)
    assert len(payments) == 0
    
    # Verify 10th assignment (reaches threshold)
    verify_assignment("assign_10", reviewer_id)
    
    # Check batch payment created
    payments = get_payments(reviewer_id)
    assert len(payments) == 1
    assert payments[0]["payment_type"] == "batch"
```

---

## Migration Plan

### Data Export from Airtable

```python
# scripts/export_airtable.py

from pyairtable import Table
import json

def export_airtable_data():
    """Export all data from Airtable"""
    
    # Books
    books_table = Table(api_key, base_id, "Books")
    books = books_table.all()
    with open("data/books.json", "w") as f:
        json.dump(books, f, indent=2)
    
    # Reviewers
    reviewers_table = Table(api_key, base_id, "Reviewers")
    reviewers = reviewers_table.all()
    with open("data/reviewers.json", "w") as f:
        json.dump(reviewers, f, indent=2)
    
    # Generated_Reviews
    reviews_table = Table(api_key, base_id, "Generated_Reviews")
    reviews = reviews_table.all()
    with open("data/reviews.json", "w") as f:
        json.dump(reviews, f, indent=2)
    
    # Assignments
    assignments_table = Table(api_key, base_id, "Assignments")
    assignments = assignments_table.all()
    with open("data/assignments.json", "w") as f:
        json.dump(assignments, f, indent=2)
    
    # Payments
    payments_table = Table(api_key, base_id, "Payments")
    payments = payments_table.all()
    with open("data/payments.json", "w") as f:
        json.dump(payments, f, indent=2)
    
    print("Export complete!")
```

### Data Import to PostgreSQL

```python
# scripts/import_to_postgres.py

import json
from app.database import SessionLocal
from app.models import Book, Reviewer, GeneratedReview, Assignment, Payment

def import_data():
    """Import exported Airtable data to PostgreSQL"""
    db = SessionLocal()
    
    try:
        # Import Books
        with open("data/books.json") as f:
            books_data = json.load(f)
            for book in books_data:
                fields = book['fields']
                db_book = Book(
                    asin=fields['ASIN (Amazon)'],
                    title=fields['Title'],
                    subtitle=fields.get('Subtitle'),
                    description=fields.get('Description'),
                    product_url=fields.get('Product URL'),
                    price=fields.get('Price'),
                    language=fields['Language'],
                    nb_reviewers_needed=fields.get('Nb Reviewers Needed', 10),
                    status='pending',
                    reviews_generated=fields.get('Reviews Generated', False),
                    reviewers_notified=fields.get('Reviewers Notified', False)
                )
                db.add(db_book)
        
        # Import Reviewers
        with open("data/reviewers.json") as f:
            reviewers_data = json.load(f)
            for reviewer in reviewers_data:
                fields = reviewer['fields']
                db_reviewer = Reviewer(
                    reviewer_id=fields['Reviewer ID'],
                    name=fields['Name'],
                    email=fields.get('Email'),
                    telegram_user_id=fields['Telegram User ID'],
                    language=fields['Language'],
                    payment_method=fields.get('Payment Method', 'wise'),
                    payment_details={
                        'wise_email': fields.get('Payment Details')
                    },
                    batch_size=fields.get('Batch Size', 1),
                    batch_amount=fields.get('Batch Amount'),
                    status=fields.get('Status', 'active')
                )
                db.add(db_reviewer)
        
        # Similar for other tables...
        
        db.commit()
        print("Import complete!")
        
    except Exception as e:
        db.rollback()
        print(f"Import failed: {e}")
    finally:
        db.close()
```

---

## Summary & Next Steps

### What We're Building:

✅ **Complete Backend:** FastAPI + PostgreSQL + Redis  
✅ **Telegram Bot:** Python bot replacing n8n workflows  
✅ **RAG AI System:** High-quality review generation  
✅ **Background Jobs:** Celery for async operations  
✅ **Payment Integration:** Wise API automation  
✅ **Admin API:** Full control via REST API  

### Timeline: **6-8 weeks**

### Budget: **€7,000-€11,000**

### Next Steps:

1. **Week 1:** Set up development environment & database
2. **Week 2:** Build core API endpoints
3. **Week 3:** Integrate Telegram bot
4. **Week 4:** Implement RAG system
5. **Week 5:** Integrate Wise API
6. **Week 6:** Data migration & testing
7. **Week 7-8:** Admin dashboard & final polish

---

**Ready to start building? Let's do this! 🚀**
