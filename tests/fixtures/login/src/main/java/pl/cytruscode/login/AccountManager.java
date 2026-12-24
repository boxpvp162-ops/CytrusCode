package pl.cytruscode.login;

import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.File;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

public final class AccountManager {

    public enum RegisterResult { SUCCESS, ALREADY_REGISTERED, TOO_SHORT, TOO_LONG }
    public enum LoginResult { SUCCESS, NOT_REGISTERED, WRONG_PASSWORD, ALREADY_AUTHENTICATED }

    private static final int ITERATIONS = 65536;
    private static final int KEY_LENGTH = 256;
    private static final int SALT_BYTES = 16;

    private final CytrusLoginPlugin plugin;
    private final File file;
    private final Map<UUID, Account> accounts = new HashMap<UUID, Account>();
    private final SecureRandom random = new SecureRandom();

    public AccountManager(CytrusLoginPlugin plugin) {
        this.plugin = plugin;
        this.file = new File(plugin.getDataFolder(), "accounts.yml");
        load();
    }

    public int minLength() {
        return Math.max(4, plugin.getConfig().getInt("settings.min-password-length", 6));
    }

    public int maxLength() {
        return Math.max(minLength(), plugin.getConfig().getInt("settings.max-password-length", 32));
    }

    public boolean isRegistered(UUID uuid) {
        return accounts.containsKey(uuid);
    }

    public int getAccountCount() {
        return accounts.size();
    }

    public RegisterResult register(Player player, String password) {
        if (accounts.containsKey(player.getUniqueId())) {
            return RegisterResult.ALREADY_REGISTERED;
        }
        if (password.length() < minLength()) {
            return RegisterResult.TOO_SHORT;
        }
        if (password.length() > maxLength()) {
            return RegisterResult.TOO_LONG;
        }
        String hash = hashPassword(password);
        if (hash == null) {
            return RegisterResult.TOO_SHORT;
        }
        accounts.put(player.getUniqueId(), new Account(player.getName(), hash));
        save();
        return RegisterResult.SUCCESS;
    }

    public LoginResult login(Player player, String password) {
        Account account = accounts.get(player.getUniqueId());
        if (account == null) {
            return LoginResult.NOT_REGISTERED;
        }
        if (plugin.isAuthenticated(player)) {
            return LoginResult.ALREADY_AUTHENTICATED;
        }
        if (!verifyPassword(password, account.passwordHash)) {
            return LoginResult.WRONG_PASSWORD;
        }
        return LoginResult.SUCCESS;
    }

    public String getAccountName(UUID uuid) {
        Account account = accounts.get(uuid);
        return account == null ? null : account.name;
    }

    private void load() {
        accounts.clear();
        if (!file.exists()) {
            return;
        }
        YamlConfiguration data = YamlConfiguration.loadConfiguration(file);
        ConfigurationSection section = data.getConfigurationSection("accounts");
        if (section == null) {
            return;
        }
        for (String key : section.getKeys(false)) {
            try {
                UUID uuid = UUID.fromString(key);
                String name = section.getString(key + ".name", "Gracz");
                String hash = section.getString(key + ".password", "");
                if (!hash.isEmpty()) {
                    accounts.put(uuid, new Account(name, hash));
                }
            } catch (IllegalArgumentException ignored) {
                plugin.getLogger().warning("Pominieto niepoprawny wpis konta: " + key);
            }
        }
    }

    private void save() {
        YamlConfiguration data = new YamlConfiguration();
        for (Map.Entry<UUID, Account> entry : accounts.entrySet()) {
            String base = "accounts." + entry.getKey().toString();
            data.set(base + ".name", entry.getValue().name);
            data.set(base + ".password", entry.getValue().passwordHash);
        }
        try {
            File parent = file.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            data.save(file);
        } catch (IOException exception) {
            plugin.getLogger().severe("Nie mozna zapisac accounts.yml: " + exception.getMessage());
        }
    }

    private String hashPassword(String password) {
        byte[] salt = new byte[SALT_BYTES];
        random.nextBytes(salt);
        byte[] derived = derive(password.toCharArray(), salt, ITERATIONS, KEY_LENGTH);
        if (derived == null) {
            return null;
        }
        return "pbkdf2$" + ITERATIONS + "$" + Base64.getEncoder().encodeToString(salt) + "$" + Base64.getEncoder().encodeToString(derived);
    }

    private boolean verifyPassword(String password, String stored) {
        try {
            String[] parts = stored.split("\\$");
            if (parts.length != 4 || !"pbkdf2".equals(parts[0])) {
                return false;
            }
            int iterations = Integer.parseInt(parts[1]);
            byte[] salt = Base64.getDecoder().decode(parts[2]);
            byte[] expected = Base64.getDecoder().decode(parts[3]);
            byte[] actual = derive(password.toCharArray(), salt, iterations, expected.length * 8);
            return actual != null && MessageDigest.isEqual(expected, actual);
        } catch (RuntimeException exception) {
            return false;
        }
    }

    private byte[] derive(char[] password, byte[] salt, int iterations, int keyLength) {
        PBEKeySpec spec = new PBEKeySpec(password, salt, iterations, keyLength);
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return factory.generateSecret(spec).getEncoded();
        } catch (Exception exception) {
            plugin.getLogger().severe("Blad hashowania hasla: " + exception.getMessage());
            return null;
        } finally {
            spec.clearPassword();
        }
    }

    private static final class Account {
        private final String name;
        private final String passwordHash;

        private Account(String name, String passwordHash) {
            this.name = name;
            this.passwordHash = passwordHash;
        }
    }
}
