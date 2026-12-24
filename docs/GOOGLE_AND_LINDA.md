# Linda and Google Maps on DELL

## Try Linda

Open [Security](http://127.0.0.1:53400/) and select **Ask Linda**. Try “Where do I clock in?”, “Report an incident” or “Site map”. Choose the suggested button. On the landing page a protected destination goes through sign-in first. Inside the workspace you can also choose **Browse sections**. The client portal offers shortcuts to its own controls.

Linda chats automatically in the signed-in workspace and client portal when configured. The public landing page uses local matching. **Open shortcuts** brings back the menu during a conversation. **Start over** clears the conversation on this page. Buttons navigate or focus a control. They cannot change records, dispatch help or bypass page permissions.

## Configure Google on DELL

Edit only `.local/google.json` in the repository root. This local plaintext file is ignored by Git. Keep it private and exclude it from handover packages. On a fresh checkout, copy [the empty template](../backend/scripts/google.example.json) there once. Paste each key inside its own quotes. Never use a server key in the browser slot.

1. In Google Cloud select your development project, link billing and enable the [Maps JavaScript API](https://console.cloud.google.com/apis/library/maps-backend.googleapis.com). Review [Google's setup instructions](https://developers.google.com/maps/documentation/javascript/get-api-key).
2. Go to [Credentials](https://console.cloud.google.com/apis/credentials). Use **Show key** on a dedicated Maps key or **Create credentials → API key**. Under **Application restrictions** choose **Websites** and add `http://localhost:53400/*`. Under **API restrictions** allow only **Maps JavaScript API**. Save. The browser can see this key. Follow [Google's restriction guidance](https://developers.google.com/maps/api-security-best-practices) and set usage limits appropriate to the project.
3. Set `GOOGLE_MAPS_BROWSER_KEY`, save and refresh the workspace. Keep using `127.0.0.1` for sign-in. Only the isolated map frame uses `localhost`. It sends the origin as the referrer. A different deployment needs its own allowed origin and configuration.
4. Open [Google AI Studio API keys](https://aistudio.google.com/apikey). If needed, use **Dashboard → Projects → Import projects** to select your Cloud project. Create a separate key for the Gemini API using [Google's key guide](https://ai.google.dev/gemini-api/docs/api-key). Save it as `GEMINI_API_KEY` for server use only. Refresh the signed-in workspace or client portal to enable automatic replies.

## Try a conversation

After signing in, choose **Ask Linda**. Try “Hey Linda, how are you?” Expect a conversational reply without a list of sections. Ask “Where should I plan next week’s shifts?” then “What if two of them overlap?” Choose **Shift schedule →**. Reopen Linda and ask “What does step 2 mean?” Look for the highlighted step about **Unavailable guards** and an explanation of when that list appears. In the client portal try “Where do I find my site report?” The button should focus the relevant control. Linda cannot see your records or act on your behalf.

For guided tasks Linda shows two or three numbered steps under the first suggested button. The app uses [local English instructions](../web/public/operations/linda-guides.js) for these replies, including when the model picks the destination. General conversation can use the model’s wording. Direct references such as “Explain step 2” stay local and highlight the matching step in the last available guide. Recent eligible exchanges can include the steps shown. **Start over** clears both the guide and the conversation.

**Chat privacy** explains what is shared. Each eligible message may incur a charge. The server sends that message, up to three recent eligible exchanges and static menu guidance to [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) with `store: false`. It does not attach database records. History stays in page memory between messages and is cleared on reset or page exit. SOS and common credential patterns stay local. Pattern checks cannot identify all confidential information. Leave private details out of chat.

The server accepts plain replies and up to three verified menu IDs. The interface checks each destination again before navigation. Generated answers can be inaccurate. Check the actual screen for current status. The server allows one request at a time and ten per minute across both views. Errors fall back to local replies. A billing error pauses provider calls on that page until refresh. [Google documents 402](https://aistudio.google.com/docs/api-errors) as depleted prepaid credits. Check the key’s project in [Google AI Studio billing](https://aistudio.google.com/billing).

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

### Conversational Linda on 23 December 2026

Codex implemented and tested the update on DELL. Live authenticated preview requests returned HTTP 200 for a greeting, shift planning, an overlap follow-up and thanks. The greeting and thanks returned no menu IDs. The follow-up retained the schedule topic. A portal answer initially claimed to have opened the report. After adding instructions and a wording check for common action claims, the live retest directed the user to Site report. This check cannot guarantee the accuracy of every reply.

All 545 backend script tests passed. The in-app browser connection was unavailable, so visual verification of the updated chat and clicks remains pending. The scoped Project Manager helper was absent and independent review remains pending.

### Chrome walkthrough on 24 December 2026

Codex tested the conversational update in a separate Chrome tab on DELL using the local Operations desk demo. Linda answered “Hey Linda, how are you?” with a greeting and a question about the shift. No provider checkbox or unrelated shortcuts appeared. After navigating to Shift schedule and reopening the chat, Linda understood “How can I tell if two of those overlap?” as a scheduling conflict. She identified the page but gave no steps for finding an overlap. Switching to clock-in returned Attendance.

On reconnect, Chrome reported a refused connection. Codex restarted the existing local preview and continued in a fresh demo session. Linda suggested Incident log and understood a follow-up about investigating one of those incidents after navigation. Start over cleared the visible messages and restored the initial shortcuts.

Codex clicked four suggested buttons and verified the page headings and routes for Shift schedule (`#schedule`), Attendance (`#attendance`), Incident log (Site incidents, `#incidents`) and Investigations (`#investigations`). No operational records were changed. The interface does not identify the provider for each reply. Independent review remains pending.

### Step-by-step walkthrough on 24 December 2026

Codex implemented and tested the guides in a separate Chrome tab on DELL. The landing page offered sign-in for Shift schedule and opened the selected page after demo sign-in. The first signed-in overlap reply paired the guide with conflicting generated instructions about red markers. Codex changed guided replies to use a single local set of instructions and added a regression test. On replay the greeting remained conversational, the schedule question showed the planning steps, and the overlap follow-up showed one list. “What does step 2 mean?” explained when the unavailable list appears and highlighted step 2.

The Attendance button opened the correct page. Reopening Linda preserved the clock-in instructions, and “And when I finish my shift?” brought up clock-out steps. Start over restored the greeting and shortcuts. The Incident log button opened Site incidents with Assigned site, Cases and Status history visible. A follow-up about investigating one of those cases offered Investigations and opened the page with Queue and Actions. No operational records were changed.

All 549 backend script tests passed, including the guide and follow-up checks. Chrome covered the examples above. The portal guide was checked by automated tests only. Individual provider calls were not verified in Chrome. The scoped Project Manager helper was unavailable on DELL. Independent review and formal acceptance remain pending.
