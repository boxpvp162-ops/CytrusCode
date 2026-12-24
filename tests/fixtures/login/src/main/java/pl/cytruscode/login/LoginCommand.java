package pl.cytruscode.login;

import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public final class LoginCommand implements CommandExecutor {

    private final CytrusLoginPlugin plugin;

    public LoginCommand(CytrusLoginPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player)) {
            sender.sendMessage("Tej komendy moze uzyc tylko gracz.");
            return true;
        }
        Player player = (Player) sender;
        Messages messages = plugin.messages();

        if (args.length != 1) {
            player.sendMessage(messages.get("login.usage"));
            return true;
        }

        AccountManager.LoginResult result = plugin.accounts().login(player, args[0]);
        switch (result) {
            case NOT_REGISTERED:
                player.sendMessage(messages.get("login.not-registered"));
                break;
            case ALREADY_AUTHENTICATED:
                player.sendMessage(messages.get("login.already-logged"));
                break;
            case WRONG_PASSWORD:
                player.sendMessage(messages.get("login.wrong-password"));
                break;
            case SUCCESS:
                plugin.setAuthenticated(player, true);
                plugin.cancelLoginTimeout(player.getUniqueId());
                player.sendMessage(messages.get("login.success"));
                plugin.showTitle(player, "login.title-success", "login.title-success-sub", "login", "{player}", player.getName());
                plugin.playFeedback(player, Sound.ENTITY_EXPERIENCE_ORB_PICKUP);
                if (plugin.getConfig().getBoolean("settings.teleport-to-spawn-on-login", false)) {
                    Location location = plugin.getLoginLocation(player.getUniqueId());
                    if (location != null) {
                        player.teleport(location);
                    }
                }
                break;
            default:
                player.sendMessage(messages.get("login.error"));
                break;
        }
        return true;
    }
}
