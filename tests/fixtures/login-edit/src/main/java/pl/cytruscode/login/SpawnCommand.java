package pl.cytruscode.login;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Sound;
import org.bukkit.World;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public final class SpawnCommand implements CommandExecutor {

    private final CytrusLoginPlugin plugin;

    public SpawnCommand(CytrusLoginPlugin plugin) {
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

        if (!player.hasPermission("cytruslogin.spawn")) {
            player.sendMessage(messages.get("spawn.no-permission"));
            return true;
        }

        String worldName = plugin.getConfig().getString("spawn.world", "world");
        World world = Bukkit.getWorld(worldName);
        if (world == null) {
            player.sendMessage(messages.get("spawn.not-set"));
            return true;
        }

        Location location = new Location(
                world,
                plugin.getConfig().getDouble("spawn.x", 0.5D),
                plugin.getConfig().getDouble("spawn.y", 64.0D),
                plugin.getConfig().getDouble("spawn.z", 0.5D),
                (float) plugin.getConfig().getDouble("spawn.yaw", 0.0D),
                (float) plugin.getConfig().getDouble("spawn.pitch", 0.0D)
        );
        player.teleport(location);
        player.playSound(location, Sound.ENTITY_ENDERMAN_TELEPORT, 1.0F, 1.0F);
        player.sendMessage(messages.get("spawn.teleported"));
        return true;
    }
}
