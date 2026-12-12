import "dotenv/config";
import { MainRouter } from "./routers/main-router";
import { BackupTransferRouter } from "./backup-transfer";
import { SbomRouter } from "./sbom";
import { OidcRouter } from "./oidc";
import { cspReportRouter, securityHeaders } from "./security-headers";
import * as fs from "node:fs";
import { PackageJson } from "type-fest";
import { Database } from "./database";
import packageJSON from "../package.json";
import { log } from "./log";
import * as socketIO from "socket.io";
import express, { Express } from "express";
import { parse } from "ts-command-line-args";
import https from "https";
import http from "http";
import { Router } from "./router";
import { Socket } from "socket.io";
import { MainSocketHandler } from "./socket-handlers/main-socket-handler";
import { SocketHandler } from "./socket-handler";
import { Settings } from "./settings";
import checkVersion from "./check-version";
import dayjs from "dayjs";
import { R } from "redbean-node";
import { genSecret, isDev, LooseObject } from "../common/util-common";
import { generatePasswordHash } from "./password-hash";
import { Bean } from "redbean-node/dist/bean";
import { Arguments, Config, KontamaSocket } from "./util-server";
import { envSetting } from "./env";
import { DockerSocketHandler } from "./agent-socket-handlers/docker-socket-handler";
import { JobSocketHandler } from "./agent-socket-handlers/job-socket-handler";
import { EnforcementSocketHandler } from "./agent-socket-handlers/enforcement-socket-handler";
import { JobScheduler } from "./jobs";
import expressStaticGzip from "express-static-gzip";
import path from "path";
import { TerminalSocketHandler } from "./agent-socket-handlers/terminal-socket-handler";
import { Stack } from "./stack";
import { Cron } from "croner";
import gracefulShutdown from "http-graceful-shutdown";
import { User } from "./models/user";
import childProcessAsync from "promisify-child-process";
import { AgentManager } from "./agent-manager";
import { AgentProxySocketHandler } from "./socket-handlers/agent-proxy-socket-handler";
import { AgentSocketHandler } from "./agent-socket-handler";
import { AgentSocket } from "../common/agent-socket";
import { ManageAgentSocketHandler } from "./socket-handlers/manage-agent-socket-handler";
import { TemplateSocketHandler } from "./socket-handlers/template-socket-handler";
import { UserSocketHandler } from "./socket-handlers/user-socket-handler";
import { recordAudit } from "./audit";
import { isRole, mayCall, warnUnlisted } from "./permissions";
import type { Role } from "./permissions";
import { touchLogin } from "./users";
import { Terminal } from "./terminal";
import { DashboardSocketHandler } from "./agent-socket-handlers/dashboard-socket-handler";
import { ImageSocketHandler } from "./agent-socket-handlers/image-socket-handler";
import { VolumeSocketHandler } from "./agent-socket-handlers/volume-socket-handler";
import { NetworkSocketHandler } from "./agent-socket-handlers/network-socket-handler";
import { FilesSocketHandler } from "./agent-socket-handlers/files-socket-handler";
import { GitSocketHandler } from "./agent-socket-handlers/git-socket-handler";
import { RegistrySocketHandler } from "./agent-socket-handlers/registry-socket-handler";
import { ScanSocketHandler } from "./agent-socket-handlers/scan-socket-handler";
import { SignatureSocketHandler } from "./agent-socket-handlers/signature-socket-handler";
import { VulnScanner } from "./scans";
import { SignatureChecker } from "./signatures";
import { initDockerConfig } from "./registries";
import { initToolCa } from "./tool-container";
import { GitSync } from "./git-sync";
import { ImageUpdateChecker } from "./image-updates";
import { StatsHistory } from "./stack-details";
import { watchStackStatuses } from "./activity";
import { startAudit } from "./audit";

export class KontamaServer {
    app : Express;
    httpServer : http.Server;
    packageJSON : PackageJson;
    io : socketIO.Server;
    config : Config;
    indexHTML : string = "";

    /**
     * List of express routers
     */
    routerList : Router[] = [
        new MainRouter(),
        new BackupTransferRouter(),
        new SbomRouter(),
        new OidcRouter(),
    ];

    /**
     * List of socket handlers (no agent support)
     */
    socketHandlerList : SocketHandler[] = [
        new MainSocketHandler(),
        new ManageAgentSocketHandler(),
        new TemplateSocketHandler(),
        new UserSocketHandler(),
    ];

    agentProxySocketHandler = new AgentProxySocketHandler();

    /**
     * List of socket handlers (support agent)
     */
    agentSocketHandlerList : AgentSocketHandler[] = [
        new DockerSocketHandler(),
        new TerminalSocketHandler(),
        new DashboardSocketHandler(),
        new ImageSocketHandler(),
        new VolumeSocketHandler(),
        new NetworkSocketHandler(),
        new FilesSocketHandler(),
        new GitSocketHandler(),
        new RegistrySocketHandler(),
        new ScanSocketHandler(),
        new JobSocketHandler(),
        new EnforcementSocketHandler(),
        new SignatureSocketHandler(),
    ];

    /**
     * Show Setup Page
     */
    needSetup = false;

    jwtSecret : string = "";

    stacksDir : string = "";

    /**
     *
     */
    constructor() {
        // Catch unexpected errors here
        let unexpectedErrorHandler = (error : unknown) => {
            console.trace(error);
            console.error("If you keep encountering errors, please report to https://github.com/Thoemmy/kontama");
        };
        process.addListener("unhandledRejection", unexpectedErrorHandler);
        process.addListener("uncaughtException", unexpectedErrorHandler);

        if (!process.env.NODE_ENV) {
            process.env.NODE_ENV = "production";
        }

        // Log NODE ENV
        log.info("server", "NODE_ENV: " + process.env.NODE_ENV);

        // Default stacks directory
        let defaultStacksDir;
        if (process.platform === "win32") {
            defaultStacksDir = "./stacks";
        } else {
            defaultStacksDir = "/opt/stacks";
        }

        // Define all possible arguments
        let args = parse<Arguments>({
            sslKey: {
                type: String,
                optional: true,
            },
            sslCert: {
                type: String,
                optional: true,
            },
            sslKeyPassphrase: {
                type: String,
                optional: true,
            },
            port: {
                type: Number,
                optional: true,
            },
            hostname: {
                type: String,
                optional: true,
            },
            dataDir: {
                type: String,
                optional: true,
            },
            stacksDir: {
                type: String,
                optional: true,
            },
            enableConsole: {
                type: Boolean,
                optional: true,
                defaultValue: false,
            }
        });

        this.config = args as Config;

        // Load from environment variables or default values if args are not set
        this.config.sslKey = args.sslKey || envSetting("SSL_KEY") || undefined;
        this.config.sslCert = args.sslCert || envSetting("SSL_CERT") || undefined;
        this.config.sslKeyPassphrase = args.sslKeyPassphrase || envSetting("SSL_KEY_PASSPHRASE") || undefined;
        this.config.port = args.port || Number(envSetting("PORT")) || 5001;
        this.config.hostname = args.hostname || envSetting("HOSTNAME") || undefined;
        this.config.dataDir = args.dataDir || envSetting("DATA_DIR") || "./data/";
        this.config.stacksDir = args.stacksDir || envSetting("STACKS_DIR") || defaultStacksDir;
        this.config.enableConsole = args.enableConsole || envSetting("ENABLE_CONSOLE") === "true" || false;
        this.stacksDir = this.config.stacksDir;

        log.debug("server", this.config);

        this.packageJSON = packageJSON as PackageJson;

        try {
            this.indexHTML = fs.readFileSync("./frontend-dist/index.html").toString();
        } catch (e) {
            // "dist/index.html" is not necessary for development
            if (process.env.NODE_ENV !== "development") {
                log.error("server", "Error: Cannot find 'frontend-dist/index.html', did you install correctly?");
                process.exit(1);
            }
        }

        // Create express
        this.app = express();

        // Create HTTP server
        if (this.config.sslKey && this.config.sslCert) {
            log.info("server", "Server Type: HTTPS");
            this.httpServer = https.createServer({
                key: fs.readFileSync(this.config.sslKey),
                cert: fs.readFileSync(this.config.sslCert),
                passphrase: this.config.sslKeyPassphrase,
            }, this.app);
        } else {
            log.info("server", "Server Type: HTTP");
            this.httpServer = http.createServer(this.app);
        }

        // Content-Security-Policy and friends, for every response
        this.app.use(securityHeaders());
        this.app.use(cspReportRouter());

        // Binding Routers
        for (const router of this.routerList) {
            this.app.use(router.create(this.app, this));
        }

        // Static files
        this.app.use("/", expressStaticGzip("frontend-dist", {
            enableBrotli: true,
        }));

        // Universal Route Handler, must be at the end of all express routes.
        this.app.get("*", async (_request, response) => {
            response.send(this.indexHTML);
        });

        // Allow all CORS origins in development
        let cors = undefined;
        if (isDev) {
            cors = {
                origin: "*",
            };
        }

        // Create Socket.io
        this.io = new socketIO.Server(this.httpServer, {
            cors,
            allowRequest: (req, callback) => {
                let isOriginValid = true;
                const bypass = isDev || process.env.UPTIME_KUMA_WS_ORIGIN_CHECK === "bypass";

                if (!bypass) {
                    let host = req.headers.host;

                    // If this is set, it means the request is from the browser
                    let origin = req.headers.origin;

                    // If this is from the browser, check if the origin is allowed
                    if (origin) {
                        try {
                            let originURL = new URL(origin);

                            if (host !== originURL.host) {
                                isOriginValid = false;
                                log.error("auth", `Origin (${origin}) does not match host (${host}), IP: ${req.socket.remoteAddress}`);
                            }
                        } catch (e) {
                            // Invalid origin url, probably not from browser
                            isOriginValid = false;
                            log.error("auth", `Invalid origin url (${origin}), IP: ${req.socket.remoteAddress}`);
                        }
                    } else {
                        log.info("auth", `Origin is not set, IP: ${req.socket.remoteAddress}`);
                    }
                } else {
                    log.debug("auth", "Origin check is bypassed");
                }

                callback(null, isOriginValid);
            }
        });

        this.io.on("connection", async (socket: Socket) => {
            let kontamaSocket = socket as KontamaSocket;
            kontamaSocket.instanceManager = new AgentManager(kontamaSocket);
            kontamaSocket.emitAgent = (event : string, ...args : unknown[]) => {
                let obj = args[0];
                if (typeof(obj) === "object") {
                    let obj2 = obj as LooseObject;
                    obj2.endpoint = kontamaSocket.endpoint;
                }
                kontamaSocket.emit("agent", event, ...args);
            };

            if (typeof(socket.request.headers.endpoint) === "string") {
                kontamaSocket.endpoint = socket.request.headers.endpoint;
            } else {
                kontamaSocket.endpoint = "";
            }

            if (kontamaSocket.endpoint) {
                log.info("server", "Socket connected (agent), as endpoint " + kontamaSocket.endpoint);
            } else {
                log.info("server", "Socket connected (direct)");
            }

            this.sendInfo(kontamaSocket, true);

            // Each event needs a role (permissions.ts). Checked here, before
            // any handler, also for events passed on to other hosts.
            kontamaSocket.use((packet, next) => {
                if (!kontamaSocket.userID) {
                    // Not signed in: the handlers answer that themselves
                    return next();
                }
                const [ event, ...args ] = packet;
                const name = event === "agent" ? String(args[1] ?? "") : String(event);
                const rest = event === "agent" ? args.slice(2) : args;
                // The host's own console (named "console") needs admin, also to type into or watch it
                const consoleTerminal = [ "terminalInput", "terminalResize", "terminalJoin" ].includes(name) && rest[0] === "console";
                // "Deploy anyway" past enforcement ({ force: true } on any action) is for admins
                const forcing = rest.some(arg => typeof arg === "object" && arg !== null && (arg as { force?: unknown }).force === true);
                const checked = consoleTerminal ? "mainTerminal" : forcing ? "deployAnyway" : name;
                if (mayCall(kontamaSocket.userRole, checked)) {
                    return next();
                }
                log.warn("permissions", `Denied ${checked === name ? name : `${name} (${checked})`} for user ${kontamaSocket.userID} (${kontamaSocket.userRole})`);
                recordAudit({ action: "permission_denied",
                    socket: kontamaSocket,
                    ok: false,
                    target: name });
                const callback = [ ...args ].reverse().find(arg => typeof arg === "function");
                if (typeof callback === "function") {
                    callback({
                        ok: false,
                        msg: "permissionDenied",
                        msgi18n: true,
                    });
                }
            });

            if (this.needSetup) {
                log.info("server", "Redirect to setup page");
                kontamaSocket.emit("setup");
            }

            // Create socket handlers (original, no agent support)
            for (const socketHandler of this.socketHandlerList) {
                socketHandler.create(kontamaSocket, this);
            }

            // Create Agent Socket
            let agentSocket = new AgentSocket();

            // Create agent socket handlers
            for (const socketHandler of this.agentSocketHandlerList) {
                socketHandler.create(kontamaSocket, this, agentSocket);
            }

            // Create agent proxy socket handlers
            this.agentProxySocketHandler.create2(kontamaSocket, this, agentSocket);
            warnUnlisted([ ...kontamaSocket.eventNames().map(String), ...agentSocket.eventList.keys() ]);

            // ***************************
            // Better do anything after added all socket handlers here
            // ***************************

            log.debug("auth", "check auto login");
            if (await Settings.get("disableAuth")) {
                log.info("auth", "Disabled Auth: auto login to admin");
                this.afterLogin(kontamaSocket, await R.findOne("user", " role = 'admin' AND active = 1 ORDER BY id ") as User);
                kontamaSocket.emit("autoLogin");
            } else {
                log.debug("auth", "need auth");
            }

            // Socket disconnect
            kontamaSocket.on("disconnect", () => {
                log.info("server", "Socket disconnected!");
                kontamaSocket.instanceManager.disconnectAll();
            });

        });

        this.io.on("disconnect", () => {

        });

        if (isDev) {
            setInterval(() => {
                log.debug("terminal", "Terminal count: " + Terminal.getTerminalCount());
            }, 5000);
        }
    }

    async afterLogin(socket : KontamaSocket, user : User) {
        socket.userID = user.id;
        socket.userRole = isRole(user.role) ? user.role : "viewer";
        socket.join(user.id.toString());

        this.sendInfo(socket);
        this.sendUserInfo(socket, user.username, user.auth_source === "oidc" ? "oidc" : "local");
        touchLogin(user.id).catch((e : unknown) => log.debug("auth", e));

        try {
            this.sendStackList();
        } catch (e) {
            log.error("server", e);
        }

        socket.instanceManager.sendAgentList();

        // Also connect to other Kontama instances
        socket.instanceManager.connectAll();
    }

    /**
     *
     */
    async serve() {
        // Create all the necessary directories
        this.initDataDir();

        // Connect to database
        try {
            await Database.init(this);
        } catch (e) {
            if (e instanceof Error) {
                log.error("server", "Failed to prepare your database: " + e.message);
            }
            process.exit(1);
        }

        // Audit log: client addresses, daily pruning
        startAudit(this);

        // First time setup if needed
        let jwtSecretBean = await R.findOne("setting", " `key` = ? ", [
            "jwtSecret",
        ]);

        if (! jwtSecretBean) {
            log.info("server", "JWT secret is not found, generate one.");
            jwtSecretBean = await this.initJWTSecret();
            log.info("server", "Stored JWT secret into database");
        } else {
            log.debug("server", "Load JWT secret from database.");
        }

        this.jwtSecret = jwtSecretBean.value;

        const userCount = (await R.knex("user").count("id as count").first()).count;

        log.debug("server", "User count: " + userCount);

        // If there is no record in user table, it is a new Kontama instance, need to setup
        if (userCount == 0) {
            log.info("server", "No user, need setup");
            this.needSetup = true;
        }

        // Listen
        this.httpServer.listen(this.config.port, this.config.hostname, () => {
            if (this.config.hostname) {
                log.info( "server", `Listening on ${this.config.hostname}:${this.config.port}`);
            } else {
                log.info("server", `Listening on ${this.config.port}`);
            }

            // Run every 10 seconds
            Cron("*/10 * * * * *", {
                protect: true,  // Enabled over-run protection.
            }, () => {
                //log.debug("server", "Cron job running");
                this.sendStackList(true);
            });

            // Activity log: stacks that stop by themselves
            Cron("*/30 * * * * *", {
                protect: true,
            }, () => watchStackStatuses());

            // Image update checks, every 6 hours
            new ImageUpdateChecker(this).start();

            // Vulnerability scans with Trivy (off by default)
            new VulnScanner(this).start();

            // Image signatures with cosign (off by default)
            new SignatureChecker(this).start();

            // Scheduled jobs: backups, image cleanup, stack updates
            new JobScheduler(this).start();

            // Stacks loaded from Git: fetch every 5 minutes
            new GitSync(this).start();

            // CPU and memory of each container over the last hour, for the stack page
            StatsHistory.instance.start();

            checkVersion.startInterval();
        });

        gracefulShutdown(this.httpServer, {
            signals: "SIGINT SIGTERM",
            timeout: 30000,                   // timeout: 30 secs
            development: false,               // not in dev mode
            forceExit: true,                  // triggers process.exit() at the end of shutdown process
            onShutdown: this.shutdownFunction,     // shutdown function (async) - e.g. for cleanup DB, ...
            finally: this.finalFunction,            // finally function (sync) - e.g. for logging
        });

    }

    /**
     * Emits the version information to the client.
     * @param socket Socket.io socket instance
     * @param hideVersion Should we hide the version information in the response?
     * @returns
     */
    async sendInfo(socket : Socket, hideVersion = false) {
        let versionProperty;
        let latestVersionProperty;
        let isContainer;

        if (!hideVersion) {
            versionProperty = packageJSON.version;
            latestVersionProperty = checkVersion.latestVersion;
            isContainer = (envSetting("IS_CONTAINER") === "1");
        }

        socket.emit("info", {
            // Tells a main server that this is a Kontama agent, so its version is not read as Dockge's
            app: "kontama",
            version: versionProperty,
            latestVersion: latestVersionProperty,
            isContainer,
            primaryHostname: await Settings.get("primaryHostname"),
            //serverTimezone: await this.getTimezone(),
            //serverTimezoneOffset: this.getTimezoneOffset(),
        });
    }

    /**
     * Get the IP of the client connected to the socket
     * @param {Socket} socket Socket to query
     * @returns IP of client
     */
    async getClientIP(socket : Socket) : Promise<string> {
        let clientIP = socket.client.conn.remoteAddress;

        if (clientIP === undefined) {
            clientIP = "";
        }

        if (await Settings.get("trustProxy")) {
            const forwardedFor = socket.client.conn.request.headers["x-forwarded-for"];

            if (typeof forwardedFor === "string") {
                return forwardedFor.split(",")[0].trim();
            } else if (typeof socket.client.conn.request.headers["x-real-ip"] === "string") {
                return socket.client.conn.request.headers["x-real-ip"];
            }
        }
        return clientIP.replace(/^::ffff:/, "");
    }

    /**
     * Attempt to get the current server timezone
     * If this fails, fall back to environment variables and then make a
     * guess.
     * @returns {Promise<string>} Current timezone
     */
    async getTimezone() {
        // From process.env.TZ
        try {
            if (process.env.TZ) {
                this.checkTimezone(process.env.TZ);
                return process.env.TZ;
            }
        } catch (e) {
            if (e instanceof Error) {
                log.warn("timezone", e.message + " in process.env.TZ");
            }
        }

        const timezone = await Settings.get("serverTimezone");

        // From Settings
        try {
            log.debug("timezone", "Using timezone from settings: " + timezone);
            if (timezone) {
                this.checkTimezone(timezone);
                return timezone;
            }
        } catch (e) {
            if (e instanceof Error) {
                log.warn("timezone", e.message + " in settings");
            }
        }

        // Guess
        try {
            const guess = dayjs.tz.guess();
            log.debug("timezone", "Guessing timezone: " + guess);
            if (guess) {
                this.checkTimezone(guess);
                return guess;
            } else {
                return "UTC";
            }
        } catch (e) {
            // Guess failed, fall back to UTC
            log.debug("timezone", "Guessed an invalid timezone. Use UTC as fallback");
            return "UTC";
        }
    }

    /**
     * Get the current offset
     * @returns {string} Time offset
     */
    getTimezoneOffset() {
        return dayjs().format("Z");
    }

    /**
     * Throw an error if the timezone is invalid
     * @param {string} timezone Timezone to test
     * @returns {void}
     * @throws The timezone is invalid
     */
    checkTimezone(timezone : string) {
        try {
            dayjs.utc("2013-11-18 11:55").tz(timezone).format();
        } catch (e) {
            throw new Error("Invalid timezone:" + timezone);
        }
    }

    /**
     * Initialize the data directory
     */
    initDataDir() {
        if (! fs.existsSync(this.config.dataDir)) {
            fs.mkdirSync(this.config.dataDir, { recursive: true });
        }

        // Check if a directory
        if (!fs.lstatSync(this.config.dataDir).isDirectory()) {
            throw new Error(`Fatal error: ${this.config.dataDir} is not a directory`);
        }

        // Create data/stacks directory
        if (!fs.existsSync(this.stacksDir)) {
            fs.mkdirSync(this.stacksDir, { recursive: true });
        }

        log.info("server", `Data Dir: ${this.config.dataDir}`);

        // Registry logins (docker login) in the data folder, see registries.ts
        initDockerConfig(this.config.dataDir);
        initToolCa(this.config.dataDir);
    }

    /**
     * Init or reset JWT secret
     * @returns  JWT secret
     */
    async initJWTSecret() : Promise<Bean> {
        let jwtSecretBean = await R.findOne("setting", " `key` = ? ", [
            "jwtSecret",
        ]);

        if (!jwtSecretBean) {
            jwtSecretBean = R.dispense("setting");
            jwtSecretBean.key = "jwtSecret";
        }

        jwtSecretBean.value = generatePasswordHash(genSecret());
        await R.store(jwtSecretBean);
        return jwtSecretBean;
    }

    /**
     * Send stack list to all connected sockets
     * @param useCache
     */
    async sendStackList(useCache = false) {
        let socketList = this.io.sockets.sockets.values();

        let stackList;

        for (let socket of socketList) {
            let kontamaSocket = socket as KontamaSocket;

            // Check if the room is a number (user id)
            if (kontamaSocket.userID) {

                // Get the list only if there is a logged in user
                if (!stackList) {
                    stackList = await Stack.getStackList(this, useCache);
                }

                let map : Map<string, object> = new Map();

                for (let [ stackName, stack ] of stackList) {
                    map.set(stackName, stack.toSimpleJSON(kontamaSocket.endpoint));
                }

                log.debug("server", "Send stack list to user: " + kontamaSocket.id + " (" + kontamaSocket.endpoint + ")");
                kontamaSocket.emitAgent("stackList", {
                    ok: true,
                    stackList: Object.fromEntries(map),
                });
            }
        }
    }

    async getDockerNetworkList() : Promise<string[]> {
        let res = await childProcessAsync.spawn("docker", [ "network", "ls", "--format", "{{.Name}}" ], {
            encoding: "utf-8",
        });

        if (!res.stdout) {
            return [];
        }

        let list = res.stdout.toString().split("\n");

        // Remove empty string item
        list = list.filter((item) => {
            return item !== "";
        }).sort((a, b) => {
            return a.localeCompare(b);
        });

        return list;
    }

    async getDockerStats() : Promise<Map<string, object>> {
        let stats = new Map<string, object>();

        try {
            let res = await childProcessAsync.spawn("docker", [ "stats", "--format", "json", "--no-stream" ], {
                encoding: "utf-8",
            });

            if (!res.stdout) {
                return stats;
            }

            let lines = res.stdout?.toString().split("\n");

            for (let line of lines) {
                try {
                    let obj = JSON.parse(line);
                    stats.set(obj.Name, obj);
                } catch (e) {
                }
            }

            return stats;
        } catch (e) {
            log.error("getDockerStats", e);
            return stats;
        }
    }

    get stackDirFullPath() {
        return path.resolve(this.stacksDir);
    }

    /**
     * Shutdown the application
     * Stops all monitors and closes the database connection.
     * @param signal The signal that triggered this function to be called.
     */
    async shutdownFunction(signal : string | undefined) {
        log.info("server", "Shutdown requested");
        log.info("server", "Called signal: " + signal);

        // TODO: Close all terminals?

        await Database.close();
        Settings.stopCacheCleaner();
    }

    /**
     * Final function called before application exits
     */
    finalFunction() {
        log.info("server", "Graceful shutdown successful!");
    }

    /**
     * Force connected sockets of a user to refresh and disconnect.
     * Used for resetting password.
     * @param {string} userID
     * @param {string?} currentSocketID
     */
    /**
     * Tell the browser who is signed in and with which role
     * @param socket Socket
     * @param username Username
     */
    sendUserInfo(socket : KontamaSocket, username : string, source : "local" | "oidc") {
        socket.emit("userInfo", {
            id: socket.userID,
            username,
            role: socket.userRole,
            source,
        });
    }

    /**
     * A user's role changed: their open sessions use the new one at once
     * @param userID User ID
     * @param role New role
     */
    setUserRole(userID : number, role : Role) {
        for (const rawSocket of this.io.sockets.sockets.values()) {
            const socket = rawSocket as KontamaSocket;
            if (socket.userID === userID) {
                socket.userRole = role;
                socket.emit("userInfo", {
                    id: userID,
                    role,
                });
            }
        }
    }

    disconnectAllSocketClients(userID: number | undefined, currentSocketID? : string) {
        for (const rawSocket of this.io.sockets.sockets.values()) {
            let socket = rawSocket as KontamaSocket;
            if ((!userID || socket.userID === userID) && socket.id !== currentSocketID) {
                try {
                    socket.emit("refresh");
                    socket.disconnect();
                } catch (e) {

                }
            }
        }
    }

    isSSL() {
        return this.config.sslKey && this.config.sslCert;
    }

    getLocalWebSocketURL() {
        const protocol = this.isSSL() ? "wss" : "ws";
        const host = this.config.hostname || "localhost";
        return `${protocol}://${host}:${this.config.port}`;
    }

}
