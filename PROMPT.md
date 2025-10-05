Create a python backend and adapt the nextjs frontend that does the following:

The name of the app is poke

The user clicks on a button to start game, he puts in how much he has in $ and what the buy in is, and how many players. He then takes a picture of his cards and once he does, it starts a session, he can on each other player's turn click "call", "raise" "check" or "fold". If its a raise it has a value attached to it etc you get my point. When it gets to his turn, before that happens, run a query on a fine tuned model we have hosted on huggingface giving it the context rundown (slm). Use the response and pass it to gemini (use the openai sdk) to structure it on the decision to do, then send that back to the user and display what to do.

First, create the backend. We do not need user authentication or anything complex. Make it stupid simple. Use fastapi for rest. Do not test. Do not try to compile. Use uv commands to add packages (do not install any build tooling). Create the bare minimum MVP. Then we'll move onto the frontend