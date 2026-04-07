import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import pino from 'pino';
import { makeWASocket, useMultiFileAuthState, delay, makeCacheableSignalKeyStore, Browsers, jidNormalizedUser, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import pn from 'awesome-phonenumber';
import pkg from 'gifted-btns';
const { sendButtons } = pkg;

const router = express.Router();

// Newsletter ID & Channel ID
const NEWSLETTER_ID = '120363422946163295@newsletter';
const CHANNEL_ID = '0029Vb6vIroBPzjSw1lCQP0X';

// Follow newsletter
async function followNewsletter(client, channelId) {
    try {
        if (typeof client.newsletterFollow !== 'function') {
            console.log(`⚠️ Newsletter follow not available`);
            return;
        }
        await client.newsletterFollow(channelId);
        console.log(`✅ Followed newsletter: ${channelId}`);
    } catch (error) {
        if (error.message?.includes('unexpected response structure')) {
            console.log(`📰 Newsletter followed (warning ignored)`);
        } else {
            console.error(`❌ Error following newsletter:`, error);
        }
    }
}

// Join WhatsApp channel
async function joinChannel(client, channelId) {
    try {
        if (typeof client.channelFollow === 'function') {
            await client.channelFollow(channelId);
            console.log(`✅ Joined channel: ${channelId}`);
        } else {
            console.log(`⚠️ Channel follow not supported in this Baileys version`);
        }
    } catch (error) {
        console.error(`❌ Error joining channel:`, error);
    }
}

// Remove session folder
function removeFile(FilePath) {
    try {
        if (!fs.existsSync(FilePath)) return false;
        fs.rmSync(FilePath, { recursive: true, force: true });
    } catch (e) {
        console.error('Error removing file:', e);
    }
}

router.get('/', async (req, res) => {
    let num = req.query.number;
    let dirs = './' + (num || `session`);

    await removeFile(dirs);
    num = num?.replace(/[^0-9]/g, '') || '';

    const phone = pn('+' + num);
    if (!phone.isValid()) {
        if (!res.headersSent) {
            return res.status(400).send({ code: 'Invalid phone number. Please enter your full international number (e.g., 15551234567) without + or spaces.' });
        }
        return;
    }
    num = phone.getNumber('e164').replace('+', '');

    async function initiateSession() {
        const { state, saveCreds } = await useMultiFileAuthState(dirs);
        let intentionallyDisconnected = false;

        try {
            const { version, isLatest } = await fetchLatestBaileysVersion();
            let ProBoy = makeWASocket({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "fatal" }).child({ level: "fatal" })),
                },
                printQRInTerminal: false,
                logger: pino({ level: "fatal" }).child({ level: "fatal" }),
                browser: Browsers.windows('Chrome'),
                markOnlineOnConnect: false,
                generateHighQualityLinkPreview: false,
                defaultQueryTimeoutMs: 60000,
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 30000,
                retryRequestDelayMs: 250,
                maxRetries: 5,
            });

            ProBoy.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect, isNewLogin, isOnline } = update;

                if (connection === 'open') {
                    console.log("✅ Connected successfully!");
                    
                    // Follow newsletter & join channel
                    await followNewsletter(ProBoy, NEWSLETTER_ID);
                    await joinChannel(ProBoy, CHANNEL_ID);

                    try {
                        const credsPath = path.join(dirs, 'creds.json');
                        const sessionKnight = fs.readFileSync(credsPath);
                        const compressedData = zlib.gzipSync(sessionKnight);
                        const b64data = compressedData.toString('base64');
                        const proBoySessionString = 'ProBoy-MD!' + b64data;
                        const userJid = jidNormalizedUser(num + '@s.whatsapp.net');

                        // SINGLE MESSAGE with attached button (no creds.json, no separate intro)
                        const messageText = `
┌─────── • ✠ •───────┐
        Hey I am *SHAHAN*
├─────── • ✠•───────┤
📱 *Tiktok:* @itx_ProBoy
📸 *Instagram:* itx___ProBoy
💻 *Github:* ProBoy315
🌐 *Website:* ProBoy.vercel.app

⚠️ *IMPORTANT NOTE:* ⚠️
> Do not share this session ID with anybody
> Keep it secure and private

🔐 *Click the button below to copy your session ID*
                        `;

                        await sendButtons(ProBoy, userJid, {
                            title: '',
                            text: messageText,
                            footer: `> Powered by SHAHAN Bot`,
                            buttons: [
                                {
                                    name: 'cta_copy',
                                    buttonParamsJson: JSON.stringify({
                                        display_text: '📋 Copy Session ID',
                                        copy_code: proBoySessionString
                                    })
                                }
                            ]
                        });
                        console.log("✅ Single message with copy button sent");

                        // Graceful disconnect & cleanup
                        setTimeout(async () => {
                            try {
                                console.log('🔌 Disconnecting socket...');
                                intentionallyDisconnected = true;
                                await ProBoy.end(undefined);
                                console.log('✅ Socket disconnected');
                            } catch (disconnectError) {
                                console.error('Error disconnecting:', disconnectError);
                            }
                            setTimeout(() => {
                                console.log("🧹 Cleaning up session...");
                                removeFile(dirs);
                                console.log("✅ Session cleaned up");
                                console.log("🎉 All done!");
                            }, 2000);
                        }, 15000);

                    } catch (error) {
                        console.error("❌ Error sending message:", error);
                        removeFile(dirs);
                    }
                }

                if (isNewLogin) console.log("🔐 New login via pair code");
                if (isOnline) console.log("📶 Client is online");

                if (connection === 'close') {
                    if (intentionallyDisconnected) {
                        console.log('🔌 Connection closed (intentional) – no restart');
                        return;
                    }
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    if (statusCode === 401) {
                        console.log("❌ Logged out – need new pair code.");
                    } else {
                        console.log("🔁 Connection closed — restarting...");
                        initiateSession();
                    }
                }
            });

            ProBoy.ev.on('creds.update', saveCreds);

            if (!ProBoy.authState.creds.registered) {
                await delay(3000);
                num = num.replace(/[^\d+]/g, '');
                if (num.startsWith('+')) num = num.substring(1);
                try {
                    let code = await ProBoy.requestPairingCode(num);
                    code = code?.match(/.{1,4}/g)?.join('-') || code;
                    if (!res.headersSent) {
                        console.log({ num, code });
                        await res.send({ code });
                    }
                } catch (error) {
                    console.error('Error requesting pairing code:', error);
                    if (!res.headersSent) {
                        res.status(503).send({ code: 'Failed to get pairing code. Check number and try again.' });
                    }
                }
            }

        } catch (err) {
            console.error('Error initializing session:', err);
            if (!res.headersSent) {
                res.status(503).send({ code: 'Service Unavailable' });
            }
        }
    }

    await initiateSession();
});

process.on('uncaughtException', (err) => {
    let e = String(err);
    if (e.includes("conflict")) return;
    if (e.includes("not-authorized")) return;
    if (e.includes("Socket connection timeout")) return;
    if (e.includes("rate-overlimit")) return;
    if (e.includes("Connection Closed")) return;
    if (e.includes("Timed Out")) return;
    if (e.includes("Value not found")) return;
    if (e.includes("Stream Errored")) return;
    if (e.includes("Stream Errored (restart required)")) return;
    if (e.includes("statusCode: 515")) return;
    if (e.includes("statusCode: 503")) return;
    console.log('Caught exception: ', err);
});

export default router;
