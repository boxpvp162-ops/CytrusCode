package pl.cytruscode.login;

import org.bukkit.Sound;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public final class RegisterCommand implements CommandExecutor {

    private final CytrusLoginPlugin plugin;

    public RegisterCommand(CytrusLoginPlugin plugin) {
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

        if (args.length != 2) {
            player.sendMessage(messages.get("register.usage"));
            return true;
        }
        if (args[0].equalsIgnoreCase(args[1]) == false) {
            player.sendMessage(messages.get("register.mismatch"));
            return true;
        }

        AccountManager.RegisterResult result = plugin.accounts().register(player, args[0]);
        switch (result) {
            case ALREADY_REGISTERED:
                player.sendMessage(messages.get("register.already-registered"));
                break;
            case TOO_SHORT:
                player.sendMessage(messages.get("register.password-too-short", "{min}", String.valueOf(plugin.accounts().minLength())));
                break;
            case TOO_LONG:
                player.sendMessage(messages.get("register.password-too-long", "{max}", String.valueOf(plugin.accounts().maxLength())));
                break;
            case SUCCESS:
                player.sendMessage(messages.get("register.success"));
                plugin.showTitle(player, "login.title-registered", "login.title-registered-sub", "login");
                plugin.playFeedback(player, Sound.ENTITY_PLAYER_LEVELUP);
                break;
            default:
                player.sendMessage(messages.get("login.error"));
                break;
        }
        return true;
    }
}
