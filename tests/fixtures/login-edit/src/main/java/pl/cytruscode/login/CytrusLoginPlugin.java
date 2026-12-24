package pl.cytruscode.login;

import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.PluginCommand;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

import java.io.File;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

public final class CytrusLoginPlugin extends JavaPlugin {

    private final Set<UUID> authenticated = new HashSet<UUID>();
    private final Map<UUID, BukkitTask> timeoutTasks = new HashMap<UUID, BukkitTask>();
    private final Map<UUID, Location> loginLocations = new HashMap<UUID, Location>();

    private AccountManager accountManager;
    private Messages messages;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        File messagesFile = new File(getDataFolder(), "messages.yml");
        if (!messagesFile.exists()) {
            saveResource("messages.yml", false);
        }
        this.messages = new Messages(this);
        this.accountManager = new AccountManager(this);

        register("register", new RegisterCommand(this));
        register("login", new LoginCommand(this));
        register("spawn", new SpawnCommand(this));

        getServer().getPluginManager().registerEvents(new PlayerListener(this), this);
        getLogger().info("CytrusLogin zostal wlaczony. Zarejestrowanych kont: " + accountManager.getAccountCount());
    }

    private void register(String name, CommandExecutor executor) {
        PluginCommand command = getCommand(name);
        if (command == null) {
            getLogger().severe("Brak komendy '" + name + "' w plugin.yml!");
            return;
        }
        command.setExecutor(executor);
    }

    @Override
    public void onDisable() {
        for (BukkitTask task : timeoutTasks.values()) {
            task.cancel();
        }
        timeoutTasks.clear();
        authenticated.clear();
        loginLocations.clear();
        getLogger().info("CytrusLogin zostal wylaczony.");
    }

    public AccountManager accounts() {
        return accountManager;
    }

    public Messages messages() {
        return messages;
    }

    public boolean isAuthenticated(Player player) {
        return authenticated.contains(player.getUniqueId());
    }

    public void setAuthenticated(Player player, boolean value) {
        if (value) {
            authenticated.add(player.getUniqueId());
        } else {
            authenticated.remove(player.getUniqueId());
        }
    }

    public Location getLoginLocation(UUID uuid) {
        return loginLocations.get(uuid);
    }

    public void rememberLoginLocation(Player player) {
        loginLocations.put(player.getUniqueId(), player.getLocation().clone());
    }

    public void forgetPlayer(UUID uuid) {
        loginLocations.remove(uuid);
    }

    public void startLoginTimeout(final Player player) {
        cancelLoginTimeout(player.getUniqueId());
        long seconds = getConfig().getLong("settings.session-timeout-seconds", 300L);
        if (seconds < 5L) {
            seconds = 5L;
        }
        final UUID uuid = player.getUniqueId();
        BukkitTask task = getServer().getScheduler().runTaskLater(this, new Runnable() {
            @Override
            public void run() {
                timeoutTasks.remove(uuid);
                if (player.isOnline() && !isAuthenticated(player)) {
                    player.kickPlayer(messages.get("login.kick-timeout"));
                }
            }
        }, seconds * 20L);
        timeoutTasks.put(uuid, task);
    }

    public void cancelLoginTimeout(UUID uuid) {
        BukkitTask task = timeoutTasks.remove(uuid);
        if (task != null) {
            task.cancel();
        }
    }

    public void playFeedback(Player player, Sound sound) {
        if (!getConfig().getBoolean("settings.sound.enabled", true)) {
            return;
        }
        player.playSound(player.getLocation(), sound, 1.0F, 1.0F);
    }

    public void showTitle(Player player, String titlePath, String subtitlePath, String timing, String... replacements) {
        if (!getConfig().getBoolean("settings.title.enabled", true)) {
            return;
        }
        int fadeIn = getConfig().getInt("settings.title." + timing + "-fade-in", 10);
        int stay = getConfig().getInt("settings.title." + timing + "-stay", 50);
        int fadeOut = getConfig().getInt("settings.title." + timing + "-fade-out", 10);
        player.sendTitle(messages.raw(titlePath, replacements), messages.raw(subtitlePath, replacements), fadeIn, stay, fadeOut);
    }
}
