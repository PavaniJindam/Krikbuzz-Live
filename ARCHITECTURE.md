\# Krikbuzz Live — Architecture



\## 1. System Overview



Krikbuzz Live uses a React frontend, Node.js backend, PostgreSQL database, WebSocket communication, and Google Gemini AI services.



The frontend communicates with the backend through REST APIs and a persistent WebSocket connection.



\## 2. Architecture



```text

&#x20;            Fans (Web Browser)

&#x20;                   |

&#x20;                   v

&#x20;          React + Vite Frontend

&#x20;                   |

&#x20;         REST API + WebSocket

&#x20;                   |

&#x20;                   v

&#x20;         Node.js + Express Server

&#x20;            /           \\

&#x20;           /             \\

&#x20;          v               v

&#x20;   PostgreSQL DB      WebSocket Hub

&#x20;      (Supabase)           |

&#x20;                           v

&#x20;                    Connected Fans



&#x20;         AI Services (Gemini)

&#x20;            |       |       |

&#x20;         Commentary Chat   Ask Match



&#x20;         Replay Simulator

&#x20;                |

&#x20;                v

&#x20;         Cricket Ball Data

&#x20;                |

&#x20;                v

&#x20;         Database + WebSocket

```



\## 3. Frontend



The React application provides:



\- Signup and login.

\- Live match scoreboard.

\- Ball-by-ball feed.

\- Match details and scorecard.

\- Predictions and leaderboard.

\- Live fan chat.

\- Ask the Match interface.



\## 4. Backend



The Express server provides:



\- Authentication and role-based authorization.

\- Match and ball APIs.

\- Prediction submission and scoring.

\- Chat storage and moderation.

\- Ask the Match API.

\- Admin-only simulation and replay controls.



\## 5. Database



Supabase PostgreSQL stores:



\- Users and roles.

\- Matches and match state.

\- Ball-by-ball delivery records.

\- Predictions and points.

\- Chat messages and moderation status.



Each delivery has an increasing sequence number for reliable replay and reconnection.



\## 6. Real-Time Communication



The WebSocket hub broadcasts new deliveries to connected fans.



When a fan reconnects, the client supplies its last received sequence number. The server retrieves missed deliveries from PostgreSQL in sequence order before continuing with live events.



\## 7. Match Simulator



The project includes its own fictional T20 demo match dataset and replay simulator.



The simulator:



\- Processes deliveries sequentially.

\- Updates match scores and innings state.

\- Stores each delivery in PostgreSQL.

\- Broadcasts each delivery through WebSockets.

\- Loops continuously without resetting the delivery sequence.



\## 8. AI Integration



Google Gemini supports:



\- Ball-by-ball commentary.

\- Chat moderation.

\- Ask the Match responses.



AI failures and quota limits are handled using deterministic fallback behavior. Ask the Match uses stored match data to avoid inventing statistics.



\## 9. Security



\- Passwords are hashed using bcrypt.

\- JWT protects authenticated endpoints.

\- Fan and admin permissions are enforced on the backend.

\- Chat messages are rate-limited and moderated.

\- Environment variables store secrets outside source control.



\## 10. Deployment



The frontend is intended for deployment on Vercel, with the backend on a Node.js hosting service and PostgreSQL hosted by Supabase.

