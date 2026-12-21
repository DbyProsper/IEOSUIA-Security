# Linda and Google Maps on DELL

## Try Linda

Open [Security](http://127.0.0.1:53400/) and select **Ask Linda**. Try “Where do I clock in?”, “Report an incident” or “Site map”. Choose the suggested button. On the landing page a protected destination goes through sign-in first. Inside the workspace you can also choose **Browse sections**. The client portal offers shortcuts to its own controls.

Linda matches words and phrases locally. Messages stay in page memory and **Start over** clears the conversation. Buttons navigate or focus a control. They cannot change records, dispatch help or bypass page permissions.

## Configure Google on DELL

Edit only `.local/google.json` in the repository root. This local plaintext file is ignored by Git. Keep it private and exclude it from handover packages. On a fresh checkout, copy [the empty template](../backend/scripts/google.example.json) there once. Paste each key inside its own quotes. Never use a server key in the browser slot.

1. In Google Cloud select your development project, link billing and enable the [Maps JavaScript API](https://console.cloud.google.com/apis/library/maps-backend.googleapis.com). Review [Google's setup instructions](https://developers.google.com/maps/documentation/javascript/get-api-key).
2. Go to [Credentials](https://console.cloud.google.com/apis/credentials). Use **Show key** on a dedicated Maps key or **Create credentials → API key**. Under **Application restrictions** choose **Websites** and add `http://localhost:53400/*`. Under **API restrictions** allow only **Maps JavaScript API**. Save. The browser can see this key. Follow [Google's restriction guidance](https://developers.google.com/maps/api-security-best-practices) and set usage limits appropriate to the project.
3. Set `GOOGLE_MAPS_BROWSER_KEY`, save and refresh the workspace. Keep using `127.0.0.1` for sign-in. Only the isolated map frame uses `localhost`. It sends the origin as the referrer. A different deployment needs its own allowed origin and configuration.
4. For future use, open [Google AI Studio API keys](https://aistudio.google.com/apikey). If needed, use **Dashboard → Projects → Import projects** to select your Cloud project. Create a separate key for the Gemini API using [Google's key guide](https://ai.google.dev/gemini-api/docs/api-key). Reserve `GEMINI_API_KEY` for server use. Saving it does not activate AI or send messages to Google.

Google [deprecated Gemini 2.5 Flash](https://ai.google.dev/gemini-api/docs/deprecations#gemini-2.5-flash-models) and routes that identifier to Gemini 3.5 Flash-Lite at its rates as of 1 December 2026. Confirm the model, pricing and permitted message content before enabling any future server integration.

## Check the map

Open [Alder Business Park](http://127.0.0.1:53400/#maps/2) after signing in. If the sample has expired, use **Current reading** in the local demo with consent and the provider enabled. Choose **Open Google Maps** to request tiles. Maps usage can incur charges. The SDK loads only on request. Without a key or when Google is unavailable the local view remains usable.

Site map, zones, patrol routes, attendance, response drills and trip endpoints can display a fixed fictional reference where available. The overview links to Site map. The app checks the current actor, site scope and provider state before opening. Closing, hiding the document or reaching the time limit of up to five minutes discards the frame. Reopen to recheck access. Other sessions' changes may require a refresh.

Only Northbank Exchange, Alder Business Park and Westgate Logistics have geographic references. The frame receives the browser key and reference coordinates. Google receives map area requests and normal network metadata. Local illustrations, checkpoint grids, attendance evidence, device fixes, vehicle telemetry, names and journey histories stay outside the SDK. Live geocoding and tracking remain disabled.

## Verification

Codex implemented and tested this local preview on DELL on 22 December 2026. In-app browser checks covered Linda navigation, the client portal, keyless maps and a local SDK stand-in for loading, failures and denied access. The first sandbox test suppressed the referrer. The revised frame sent the expected loopback origin without the test workspace cookie. No active attendance assignment was available for the map walkthrough. See [automated checks](../backend/scripts/google-linda.test.mjs) for scope and consent tests.

Live Google rendering and billing have not been tested. The scoped Project Manager helper was unavailable. Independent review and formal acceptance remain pending.
