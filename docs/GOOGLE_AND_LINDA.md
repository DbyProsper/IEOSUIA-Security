# Linda and Google Maps on DELL

## Try Linda

Open [Security](http://127.0.0.1:53400/) and select **Ask Linda**. Try “Where do I clock in?”, “Report an incident” or “Site map”. Choose the suggested button. On the landing page a protected destination goes through sign-in first. Inside the workspace you can also choose **Browse sections**. The client portal offers shortcuts to its own controls.

Linda starts in local mode. The public landing page always uses local matching. **Start over** clears the conversation on this page. Buttons navigate or focus a control. They cannot change records, dispatch help or bypass page permissions.

## Configure Google on DELL

Edit only `.local/google.json` in the repository root. This local plaintext file is ignored by Git. Keep it private and exclude it from handover packages. On a fresh checkout, copy [the empty template](../backend/scripts/google.example.json) there once. Paste each key inside its own quotes. Never use a server key in the browser slot.

1. In Google Cloud select your development project, link billing and enable the [Maps JavaScript API](https://console.cloud.google.com/apis/library/maps-backend.googleapis.com). Review [Google's setup instructions](https://developers.google.com/maps/documentation/javascript/get-api-key).
2. Go to [Credentials](https://console.cloud.google.com/apis/credentials). Use **Show key** on a dedicated Maps key or **Create credentials → API key**. Under **Application restrictions** choose **Websites** and add `http://localhost:53400/*`. Under **API restrictions** allow only **Maps JavaScript API**. Save. The browser can see this key. Follow [Google's restriction guidance](https://developers.google.com/maps/api-security-best-practices) and set usage limits appropriate to the project.
3. Set `GOOGLE_MAPS_BROWSER_KEY`, save and refresh the workspace. Keep using `127.0.0.1` for sign-in. Only the isolated map frame uses `localhost`. It sends the origin as the referrer. A different deployment needs its own allowed origin and configuration.
4. Open [Google AI Studio API keys](https://aistudio.google.com/apikey). If needed, use **Dashboard → Projects → Import projects** to select your Cloud project. Create a separate key for the Gemini API using [Google's key guide](https://ai.google.dev/gemini-api/docs/api-key). Save it as `GEMINI_API_KEY` for server use only. Refresh the signed-in workspace or client portal to make the Gemini option available.

## Try Gemini navigation

After signing in, choose **Ask Linda → Use Gemini 3.5 Flash-Lite**. The option stays on for subsequent questions on this page until you uncheck it or reload. Each eligible question goes to Google and may incur a charge. The server sends the current question and static menu vocabulary to [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) with `store: false`. It does not attach chat history or database records. Some patterns, including SOS and common secret indicators, trigger local matching. These checks cannot identify all personal or confidential information.

In Operations, ask “Where can I see which guards are scheduled next week?” Look for the **Gemini 3.5 Flash-Lite** label on the reply and choose **Shift schedule →**. Gemini can suggest up to three menu IDs. Linda checks them against the current interface and supplies the text and buttons locally. Keep credentials, staff records, location history and incident details out of prompts.

The DELL server allows one Gemini request at a time and ten per minute across both views. On failure Linda shows local suggestions. **Check Gemini billing (402)** turns off Gemini for this page. [Google documents 402](https://aistudio.google.com/docs/api-errors) as depleted prepaid credits. Check the key's project in [Google AI Studio billing](https://aistudio.google.com/billing). After resolving the balance, refresh the page and opt in again.

## Check the map

Open [Alder Business Park](http://127.0.0.1:53400/#maps/2) after signing in. If the sample has expired, use **Current reading** in the local demo with consent and the provider enabled. Choose **Open Google Maps** to request tiles. Maps usage can incur charges. The SDK loads only on request. Without a key or when Google is unavailable the local view remains usable.

Site map, zones, patrol routes, attendance, response drills and trip endpoints can display a fixed fictional reference where available. The overview links to Site map. The app checks the current actor, site scope and provider state before opening. Closing, hiding the document or reaching the time limit of up to five minutes discards the frame. Reopen to recheck access. Other sessions' changes may require a refresh.

Only Northbank Exchange, Alder Business Park and Westgate Logistics have geographic references. The frame receives the browser key and reference coordinates. Google receives map area requests and normal network metadata. Local illustrations, checkpoint grids, attendance evidence, device fixes, vehicle telemetry, names and journey histories stay outside the SDK. Live geocoding and tracking remain disabled.

## Verification

Codex implemented and tested this local preview on DELL on 22 December 2026. In-app browser checks covered Linda navigation, the client portal, keyless maps and a local SDK stand-in for loading, failures and denied access. The first sandbox test suppressed the referrer. The revised frame sent the expected loopback origin without the test workspace cookie. No active attendance assignment was available for the map walkthrough. See [automated checks](../backend/scripts/google-linda.test.mjs) for scope and consent tests.

With the keys configured, Codex refreshed the expired fictional Alder reading on DELL. The live Google map displayed street tiles and the site marker. Zoom, pan and close worked in the in-app browser. No device GPS was used.

The first Linda submission selected the checkbox instead of the question input. Codex corrected the input selector and improved local matching for “scheduled”. A live question fell back to local suggestions. The provider diagnostic returned HTTP 402. A local provider simulation verified the model label, schedule button and 402 fallback. The signed-in DELL workspace opened Shift schedule from the sample question in local mode. A successful live Gemini reply remains unverified. No billing settings were changed.

All 541 backend script tests passed, including [Linda adapter checks](../backend/scripts/linda-preview.test.mjs) with simulated responses. The scoped Project Manager helper was unavailable. Independent review and formal acceptance remain pending.

### Live retry on 23 December 2026

At 08:12 UTC, Codex on DELL ran the Linda backend handler once with the sample scheduling question above. Google returned HTTP 200 with a completed `gemini-3.5-flash-lite` response. Linda validated both destinations in order, **Shift schedule** and **Post staffing**. This resolves the earlier provider check. The in-app browser was unavailable for this retry, so a live response followed by a button click in the signed-in interface still needs verification. The scoped Project Manager helper remained unavailable and no distinct reviewer has signed off.
