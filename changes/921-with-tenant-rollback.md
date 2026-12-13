Server: when a database transaction fails and its rollback fails too, the original error is reported and the broken connection is dropped rather than reused.
