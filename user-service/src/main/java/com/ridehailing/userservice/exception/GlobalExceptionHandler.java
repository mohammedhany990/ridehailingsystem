package com.ridehailing.userservice.exception;

import com.ridehailing.contract.ApiError;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.CommonCode;
import com.ridehailing.contract.UserCode;
import com.ridehailing.userservice.entity.DriverStatus;
import jakarta.persistence.EntityNotFoundException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Arrays;
import java.util.List;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BaseException.class)
    public ResponseEntity<ApiResponse<Object>> handleBaseException(BaseException ex) {

        log.warn("Handled BaseException [{}]: {}", ex.getClass().getSimpleName(), ex.getMessage());

        return ResponseEntity.status(ex.getStatus()).body(ApiResponse.failure(ex.getCode(), ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Object>> handleValidation(MethodArgumentNotValidException ex) {

        List<ApiError> errors = ex.getBindingResult()
                .getFieldErrors()
                .stream()
                .map(err -> new ApiError(CommonCode.VALIDATION_FAILED.value(), err.getDefaultMessage(), err.getField()))
                .toList();

        String error = ex.getBindingResult()
                .getFieldErrors()
                .stream()
                .map(err -> err.getField() + ": " + err.getDefaultMessage())
                .reduce((a, b) -> a + ", " + b)
                .orElse("Validation error");

        log.warn("Validation error: {}", error);

        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.failure(CommonCode.VALIDATION_FAILED, error, errors));
    }


    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Object>> handleJsonParseError(HttpMessageNotReadableException ex) {

        log.warn("Invalid request body for DriverStatus: {}", ex.getMessage());

        return buildResponse(HttpStatus.BAD_REQUEST, UserCode.REQUEST_BODY_INVALID, "Invalid request body");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiResponse<Object>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {

        String message;

        if (ex.getRequiredType() != null && ex.getRequiredType().isEnum()) {

            Object[] values = ex.getRequiredType().getEnumConstants();

            message = "Invalid value: " + ex.getValue()
                    + ". Allowed values: " + Arrays.toString(values);

        } else {
            message = "Invalid parameter: " + ex.getName();
        }

        log.warn("Type mismatch: {}", message);

        return buildResponse(HttpStatus.BAD_REQUEST, UserCode.PARAMETER_INVALID, message);
    }

    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ApiResponse<Object>> handleNotFound(EntityNotFoundException ex) {

        log.warn("Not found: {}", ex.getMessage());

        return buildResponse(HttpStatus.NOT_FOUND, UserCode.RESOURCE_NOT_FOUND, "Resource not found");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Object>> handleDataIntegrity(DataIntegrityViolationException ex) {

        log.warn("Data integrity violation: {}", ex.getMessage());

        return buildResponse(HttpStatus.CONFLICT, UserCode.CONSTRAINT_VIOLATION, "Database constraint violation");
    }

    @ExceptionHandler(RuntimeException.class)
    public ResponseEntity<ApiResponse<Object>> handleRuntime(RuntimeException ex) {

        log.error("Runtime exception occurred", ex);

        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.failure(CommonCode.REQUEST_REJECTED, ex.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Object>> handleGeneric(Exception ex) {
        if (ex instanceof org.springframework.web.ErrorResponse errorResponse) {
            return ResponseEntity.status(errorResponse.getStatusCode())
                    .body(ApiResponse.failure(CommonCode.REQUEST_REJECTED, ex.getMessage()));
        }

        log.error("Unexpected exception occurred", ex);

        return buildResponse(HttpStatus.INTERNAL_SERVER_ERROR, CommonCode.SERVER_ERROR, "Internal server error");
    }

    private ResponseEntity<ApiResponse<Object>> buildResponse(HttpStatus status, com.ridehailing.contract.ApiCode code, String message) {

        return ResponseEntity.status(status).body(ApiResponse.failure(code, message));
    }
}