package pl.cytruscode.login;

import org.bukkit.Location;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.AsyncPlayerChatEvent;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;
import org.bukkit.event.player.PlayerDropItemEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerQuitEvent;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class PlayerListener implements Listener {

    private static final Set<String> ALLOWED_COMMANDS = new HashSet<String>(Arrays.asList("/login", "/l", "/register", "/reg"));

    private final CytrusLoginPlugin plugin;

    public PlayerListener(CytrusLoginPlugin plugin) {
        this.plugin = plugin;
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        Player player = event.getPlayer();
        plugin.rememberLoginLocation(player);
        plugin.setAuthenticated(player, false);
        Messages messages = plugin.messages();

        if (plugin.accounts().isRegistered(player.getUniqueId())) {
            player.sendMessage(messages.get("login.please-login"));
            plugin.showTitle(player, "login.title-login", "login.title-login-sub", "login");
        } else {
            player.sendMessage(messages.get("login.please-register"));
            plugin.showTitle(player, "login.title-register", "login.title-register-sub", "register");
        }
        plugin.startLoginTimeout(player);
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        Player player = event.getPlayer();
        plugin.cancelLoginTimeout(player.getUniqueId());
        plugin.setAuthenticated(player, false);
        plugin.forgetPlayer(player.getUniqueId());
    }

    @EventHandler(ignoreCancelled = true)
    public void onMove(PlayerMoveEvent event) {
        Player player = event.getPlayer();
        if (plugin.isAuthenticated(player)) {
            return;
        }
        Location from = event.getFrom();
        Location to = event.getTo();
        if (to == null) {
            return;
        }
        if (from.getX() != to.getX() || from.getY() != to.getY() || from.getZ() != to.getZ() || from.getWorld() != to.getWorld()) {
            event.setTo(from);
        }
    }

    @EventHandler(ignoreCancelled = true)
    public void onDamage(EntityDamageEvent event) {
        if (event.getEntity() instanceof Player && !plugin.isAuthenticated((Player) event.getEntity())) {
            event.setCancelled(true);
        }
    }

    @EventHandler(ignoreCancelled = true)
    public void onDrop(PlayerDropItemEvent event) {
        if (!plugin.isAuthenticated(event.getPlayer())) {
            event.setCancelled(true);
        }
    }

    @EventHandler(ignoreCancelled = true)
    public void onInteract(PlayerInteractEvent event) {
        if (plugin.isAuthenticated(event.getPlayer())) {
            return;
        }
        if (event.getAction() == Action.PHYSICAL) {
            return;
        }
        event.setCancelled(true);
    }

    @EventHandler(ignoreCancelled = true)
    public void onChat(AsyncPlayerChatEvent event) {
        if (!plugin.isAuthenticated(event.getPlayer())) {
            event.setCancelled(true);
            event.getPlayer().sendMessage(plugin.messages().get("login.blocked-command"));
        }
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onCommand(PlayerCommandPreprocessEvent event) {
        Player player = event.getPlayer();
        if (plugin.isAuthenticated(player)) {
            return;
        }
        String message = event.getMessage();
        String command = message.split(" ")[0].toLowerCase(Locale.ROOT);
        if (!ALLOWED_COMMANDS.contains(command)) {
            event.setCancelled(true);
            player.sendMessage(plugin.messages().get("login.blocked-command"));
        }
    }
}
