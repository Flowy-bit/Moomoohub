require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const activeTokens = new Map();
// Le système de mémoire cache pour éviter le ban GitHub
const modCache = new Map(); 

// ==========================================
// 0. LE CATALOGUE SECRET DES MODS TENSHY
// ==========================================
// Indique ici si le mod nécessite un token (vipOnly: true) ou s'il est gratuit (vipOnly: false)
const MOD_CATALOG = {
    'fps': { 
        url: 'https://gist.githubusercontent.com/Flowy-bit/b6f6aa609a2bea83ae5ddbd3af08faf5/raw/aurora.js', 
        vipOnly: true 
    },
    'pro_v1': { 
        url: 'https://gist.githubusercontent.com/Flowy-bit/304774f22c398b4e76f15448aad67db9/raw/NoName.js', 
        vipOnly: false 
    },
    'x18k': { 
        url: '', 
        vipOnly: false 
        },
        'pro_v2': { 
        url: 'https://gist.githubusercontent.com/Flowy-bit/5cb03982aaaa0dbf7fb7eddc212591f2/raw/8e012d6b81d9054e5799380430831315d56db5be/x18k.js', 
        vipOnly: true 
    },
    'Ae86': { 
        url: 'https://gist.githubusercontent.com/Flowy-bit/14e1ff0db009afbf61dc45bacd80e87b/raw/494f42f24a1bf94ff314a23733fa864203ef64db/Ae86BySomeone.js', 
        vipOnly: true 
    },
    'faded': { 
        url: '', 
        vipOnly: true 
    },
    'chiken': { 
        url: 'https://gist.githubusercontent.com/Flowy-bit/811ae9ccc7bafae06f5f3087832cbd02/raw/c5176068227aa04ab38cfcee5fdd85c139f5ebcd/ChickenMod.js', 
        vipOnly: false
    }
};

const LUMA_URL = 'https://i.pinimg.com/1200x/a9/a8/a7/a9a8a7f2a85ffc4e3f4e083ce9822b20.jpg';

// ==========================================
// 1. LE BOT DISCORD
// ==========================================
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

// ==========================================
// 2. L'API WEB 
// ==========================================
const app = express();
app.use(cors());
app.use(express.json());

app.post('/get-mod', async (req, res) => {
    const userToken = req.body.token;
    const modId = req.body.modId;
    const reqIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    
    console.log(`[API] 🌐 Requête entrante pour le mod : ${modId}`);

    // 1. On vérifie si le mod existe dans le catalogue
    const modData = MOD_CATALOG[modId];
    if (!modData) {
        return res.status(404).send("alert('[TenShy] Mod introuvable sur le serveur.');");
    }

    // ===================================================
    // 2. LE VIDEUR (Vérification VIP)
    // ===================================================
    if (modData.vipOnly) {
        // C'est un mod VIP : on contrôle le token
        if (!activeTokens.has(userToken)) {
            console.log(`[API] ❌ Rejeté : Token inconnu ou invalide.`);
            return res.status(401).send("alert('[TenShy] Erreur : Ce mod nécessite un accès VIP valide.');"); 
        }

        const userData = activeTokens.get(userToken);

        // IP-LOCK
        if (!userData.ip) {
            userData.ip = reqIp;
            console.log(`[API] 🔒 Clé de ${userData.user} verrouillée sur l'IP : ${reqIp}`);
        } else if (userData.ip !== reqIp) {
            console.log(`[API] 🚨 Tentative de partage détectée pour la clé de ${userData.user} !`);
            activeTokens.delete(userToken);
            return res.status(403).send("alert('[TenShy] Accès bloqué : Cette clé a été partagée et est désormais détruite. Refais !login sur Discord.');");
        }
        
        // VERIFICATION DISCORD
        try {
            const guild = client.guilds.cache.get(process.env.GUILD_ID);
            const member = await guild.members.fetch(userData.userId);

            if (!member.roles.cache.has(process.env.VIP_ROLE_ID)) {
                activeTokens.delete(userToken);
                console.log(`[API] ❌ Clé bloquée : ${userData.user} n'est plus VIP !`);
                return res.status(403).send("alert('[TenShy] Accès refusé : Tu as perdu ton rôle VIP.');");
            }
        } catch (error) {
            return res.status(500).send("alert('[TenShy] Erreur serveur lors de la vérification du rôle.');");
        }
        
        console.log(`[API] ✅ Accès VIP autorisé pour ${userData.user}.`);
    } else {
        // C'est un mod gratuit : On s'en fiche du token, on laisse passer !
        console.log(`[API] 🔓 Accès libre accordé (Guest/VIP) pour le mod gratuit : ${modId}`);
    }

    // ===================================================
    // 3. CACHE MÉMOIRE & TÉLÉCHARGEMENT
    // ===================================================
    if (modCache.has(modId)) {
        console.log(`[API] ⚡ Mod ${modId} envoyé instantanément depuis le cache mémoire !`);
        return res.send(modCache.get(modId));
    }

    console.log(`[API] 📥 Téléchargement de ${modId} depuis GitHub (1ère fois)...`);

    try {
        const response = await fetch(modData.url); // On utilise l'URL du catalogue
        
        if (!response.ok) {
            console.error(`[API] ❌ Erreur GitHub : Le lien Gist pour ${modId} est mort (Erreur ${response.status})`);
            return res.status(404).send(`alert('[TenShy] Erreur fatale : Le serveur n'arrive pas à télécharger le mod sur GitHub.');`);
        }

        const codeSource = await response.text();
        
        // On sauvegarde le code dans la mémoire
        modCache.set(modId, codeSource);
        
        res.send(codeSource);
        console.log(`[API] ✅ Code validé, mis en cache et envoyé.`);
        
    } catch (error) {
        console.error("Erreur Fetch GitHub:", error);
        res.status(500).send("alert('[TenShy] Impossible de charger le mod depuis les serveurs.');");
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`[API] Serveur Web en ligne sur le port ${PORT}`);
});

// ==========================================
// 3. LA LOGIQUE DU BOT DISCORD
// ==========================================
client.on('clientReady', () => {
    console.log(`[DISCORD] Connecté avec succès en tant que ${client.user.tag}`);
});

client.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    if (message.content === '!login') {
        
        if (!message.member.roles.cache.has(process.env.VIP_ROLE_ID)) {
            const errorEmbed = new EmbedBuilder()
                .setColor('#e5383b')
                .setDescription("❌ **Access Denied**\nThis command is strictly reserved for TenShy VIP members.");
            // Ephemeral-style : seul l'auteur peut le voir via reply éphémère
            return message.reply({ embeds: [errorEmbed], ephemeral: true });
        }

        for (const [key, value] of activeTokens.entries()) {
            if (value.userId === message.author.id) {
                activeTokens.delete(key);
            }
        }

        const newToken = 'TENS-' + uuidv4().substring(0, 6);
        activeTokens.set(newToken, { 
            userId: message.author.id, 
            user: message.author.username,
            ip: null 
        });

        // Message DM avec la clé (envoyé en privé)
        const dmEmbed = new EmbedBuilder()
            .setColor('#2b2d31')
            .setTitle('🗝️ TenShy V5 Access')
            .setDescription(`Hey **${message.author.username}**,\nHere is your unique authentication key for the Moomoo.io Hub.`)
            .addFields(
                { name: 'Secret Key', value: `\`${newToken}\``, inline: false },
                { name: '⚠️ IP-Lock Security', value: 'This key will lock onto your IP address upon first use. **Sharing it with another player will result in its immediate destruction.**', inline: false }
            )
            .setThumbnail(LUMA_URL)
            .setFooter({ text: 'TenShy Secure System', iconURL: LUMA_URL })
            .setTimestamp();

        // Message de confirmation bleu, visible uniquement par l'auteur (ephemeral)
        const successEmbed = new EmbedBuilder()
            .setColor('#5865F2') // Bleu Discord
            .setDescription(`🔑 **${message.author.username}**, your key has been successfully generated. Check your DMs!`);

        try {
            await message.author.send({ embeds: [dmEmbed] });
            // ephemeral: true = visible seulement par celui qui a tapé la commande
            await message.reply({ embeds: [successEmbed], ephemeral: true });
            console.log(`[DISCORD] Clé générée pour ${message.author.username}`);
        } catch(error) {
            const mpErrorEmbed = new EmbedBuilder()
                .setColor('#e5383b')
                .setDescription("⚠️ **Error** : I can't send you a DM. Please allow private messages from members of this server.");
            await message.reply({ embeds: [mpErrorEmbed], ephemeral: true });
        }
    }
});

client.login(process.env.DISCORD_TOKEN);