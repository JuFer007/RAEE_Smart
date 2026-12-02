package com.raeesmart.backend.Service;
import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

public interface AlmacenamientoService {
    String guardarFoto(MultipartFile foto);
    Resource cargarComoRecurso(String rutaArchivo);
}
